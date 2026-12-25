import "server-only";
import { createHash } from "node:crypto";
import type { Tx } from "../db";
import { db } from "../db";
import { getObject, putObject, r2Target } from "./r2";

/**
 * Private file storage behind one interface. Files the app makes itself (PDFs, signature images,
 * payment proofs) go to the private R2 bucket when it is configured, so the database keeps only the
 * record; without R2 the bytes stay in PostgreSQL (file_blobs). Every read verifies the SHA-256
 * recorded at write time, whichever store holds the bytes.
 */
const MAX_BYTES = 10 * 1024 * 1024;

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export async function putFile(tx: Tx, input: { bytes: Uint8Array; filename: string; contentType: string; clientId?: string | null; prefix: string }) {
  if (input.bytes.byteLength > MAX_BYTES) throw new Error("file too large for database storage");
  const hash = sha256(input.bytes);
  const key = `${input.prefix}/${hash.slice(0, 16)}-${Date.now().toString(36)}`;
  const t = r2Target();
  if (t) {
    // Written before the record: if the transaction then fails, an unreferenced object is left, never a
    // record pointing at nothing.
    await putObject(t, key, input.bytes, input.contentType);
    return tx.storedFile.create({
      data: { driver: "r2", key, filename: input.filename, contentType: input.contentType, sizeBytes: input.bytes.byteLength, sha256: hash, clientId: input.clientId ?? null },
      select: { id: true, sha256: true, sizeBytes: true },
    });
  }
  return tx.storedFile.create({
    data: {
      driver: "db", key, filename: input.filename, contentType: input.contentType, sizeBytes: input.bytes.byteLength, sha256: hash,
      clientId: input.clientId ?? null, blob: { create: { bytes: Buffer.from(input.bytes) } },
    },
    select: { id: true, sha256: true, sizeBytes: true },
  });
}

export class IntegrityError extends Error {}

/** Reads a file and checks it still matches its fingerprint. Callers must authorize first. */
export async function readFile(fileId: string) {
  const f = await db.storedFile.findUnique({ where: { id: fileId }, include: { blob: true } });
  if (!f) return null;
  let bytes: Uint8Array;
  if (f.driver === "r2") {
    const t = r2Target();
    if (!t) throw new Error("R2 is not configured, cannot read an R2 file");
    const got = await getObject(t, f.key, f.sizeBytes);
    if (!got) return null;
    bytes = got;
  } else {
    if (!f.blob) return null;
    bytes = new Uint8Array(f.blob.bytes);
  }
  if (sha256(bytes) !== f.sha256 || bytes.byteLength !== f.sizeBytes) throw new IntegrityError(`file ${fileId} failed its integrity check`);
  return { bytes, filename: f.filename, contentType: f.contentType, sha256: f.sha256 };
}
