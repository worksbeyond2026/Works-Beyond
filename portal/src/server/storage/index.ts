import "server-only";
import { createHash } from "node:crypto";
import type { Tx } from "../db";
import { db } from "../db";

/**
 * Private file storage behind one interface. Driver "db" keeps bytes in PostgreSQL (file_blobs):
 * free, private and works on serverless hosts. Phase 7 adds Cloudflare R2 for large files with the
 * same functions. Every read verifies the SHA-256 recorded at write time.
 */
const MAX_BYTES = 10 * 1024 * 1024;

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

export async function putFile(tx: Tx, input: { bytes: Uint8Array; filename: string; contentType: string; clientId?: string | null; prefix: string }) {
  if (input.bytes.byteLength > MAX_BYTES) throw new Error("file too large for database storage");
  const hash = sha256(input.bytes);
  const key = `${input.prefix}/${hash.slice(0, 16)}-${Date.now().toString(36)}`;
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
  if (!f || !f.blob) return null;
  const bytes = new Uint8Array(f.blob.bytes);
  if (sha256(bytes) !== f.sha256 || bytes.byteLength !== f.sizeBytes) throw new IntegrityError(`file ${fileId} failed its integrity check`);
  return { bytes, filename: f.filename, contentType: f.contentType, sha256: f.sha256 };
}
