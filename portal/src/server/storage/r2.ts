import "server-only";
import { createHash } from "node:crypto";
import { presign, type S3Target } from "./sigv4";

/**
 * Cloudflare R2 (or any S3 compatible store) through short lived presigned URLs. The browser only ever
 * receives a URL for one object, one method and a few minutes; the access keys never leave the server.
 * Configured with R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.
 */
export function r2Target(): S3Target | null {
  const { R2_ACCOUNT_ID, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  if (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !(R2_ACCOUNT_ID || R2_ENDPOINT)) return null;
  const endpoint = (R2_ENDPOINT || `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`).replace(/\/$/, "");
  if (!/^https:\/\//.test(endpoint)) return null;
  return { endpoint, bucket: R2_BUCKET, region: process.env.R2_REGION || "auto", accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, pathStyle: true };
}

/** The origin browsers talk to for uploads and downloads, for the content security policy. */
export const r2Origin = () => { const t = r2Target(); return t ? new URL(t.endpoint).origin : null; };

export const uploadUrl = (t: S3Target, key: string) => presign(t, { method: "PUT", key, expiresSeconds: 15 * 60 });

export function downloadUrl(t: S3Target, key: string, o: { filename: string; contentType: string; inline: boolean }) {
  const safe = o.filename.replace(/["\\\r\n]/g, "_");
  return presign(t, {
    method: "GET", key, expiresSeconds: 60,
    query: { "response-content-disposition": `${o.inline ? "inline" : "attachment"}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(o.filename)}`, "response-content-type": o.contentType, "response-cache-control": "private, no-store" },
  });
}

export async function deleteObject(t: S3Target, key: string) {
  const res = await fetch(presign(t, { method: "DELETE", key, expiresSeconds: 60 }), { method: "DELETE", signal: AbortSignal.timeout(15_000) });
  if (!res.ok && res.status !== 404) throw new Error(`storage delete failed: ${res.status}`);
}

/**
 * Reads an object once, streaming: returns its size, SHA-256 and first bytes (for type detection)
 * without holding the whole file in memory.
 */
export async function inspectObject(t: S3Target, key: string, maxBytes: number) {
  const res = await fetch(presign(t, { method: "GET", key, expiresSeconds: 300 }), { signal: AbortSignal.timeout(240_000) });
  if (res.status === 404) return null;
  if (!res.ok || !res.body) throw new Error(`storage read failed: ${res.status}`);
  const hash = createHash("sha256");
  const head: Uint8Array[] = [];
  let headLen = 0;
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); return { size, sha256: null, head: new Uint8Array() }; }
    hash.update(value);
    if (headLen < 8192) { head.push(value.subarray(0, 8192 - headLen)); headLen += Math.min(value.byteLength, 8192 - headLen); }
  }
  return { size, sha256: hash.digest("hex"), head: Buffer.concat(head) };
}

/** Server side write of a small object the app made itself (PDFs, signature images, payment proofs). */
export async function putObject(t: S3Target, key: string, bytes: Uint8Array, contentType: string) {
  const res = await fetch(presign(t, { method: "PUT", key, expiresSeconds: 300 }), { method: "PUT", headers: { "content-type": contentType }, body: Buffer.from(bytes), signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`storage write failed: ${res.status}`);
}

/** Server side read of a whole object, refused above maxBytes. */
export async function getObject(t: S3Target, key: string, maxBytes: number) {
  const res = await fetch(presign(t, { method: "GET", key, expiresSeconds: 300 }), { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`storage read failed: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw new Error("stored object is larger than expected");
  return bytes;
}
