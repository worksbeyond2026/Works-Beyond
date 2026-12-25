import { createHash, createHmac } from "node:crypto";

/**
 * AWS Signature Version 4 query signing (presigned URLs) for S3 compatible storage such as Cloudflare R2.
 * Pure and dependency free, so it can be checked against AWS's published example in tests.
 */
export type S3Target = { endpoint: string; bucket: string; region: string; accessKeyId: string; secretAccessKey: string; pathStyle: boolean };

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data, "utf8").digest();
const sha = (data: string) => createHash("sha256").update(data, "utf8").digest("hex");
const amzDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function presign(t: S3Target, o: { method: "GET" | "PUT" | "DELETE" | "HEAD"; key: string; expiresSeconds: number; query?: Record<string, string>; now?: Date }) {
  if (o.expiresSeconds < 1 || o.expiresSeconds > 604800) throw new Error("presign: expiry must be 1 second to 7 days");
  const base = new URL(t.endpoint);
  const host = t.pathStyle ? base.host : `${t.bucket}.${base.host}`;
  const path = `${t.pathStyle ? `/${enc(t.bucket)}` : ""}/${o.key.split("/").map(enc).join("/")}`;
  const stamp = amzDate(o.now ?? new Date());
  const day = stamp.slice(0, 8);
  const scope = `${day}/${t.region}/s3/aws4_request`;
  const params: Record<string, string> = {
    ...(o.query ?? {}),
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${t.accessKeyId}/${scope}`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(o.expiresSeconds),
    "X-Amz-SignedHeaders": "host",
  };
  const query = Object.keys(params).sort().map((k) => `${enc(k)}=${enc(params[k]!)}`).join("&");
  const canonical = [o.method, path, query, `host:${host}`, "", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, sha(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${t.secretAccessKey}`, day), t.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", key).update(toSign, "utf8").digest("hex");
  return `${base.protocol}//${host}${path}?${query}&X-Amz-Signature=${signature}`;
}
