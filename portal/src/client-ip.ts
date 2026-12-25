/**
 * The visitor's IP address, for rate limits and the audit log.
 *
 * In production the portal is served on www.worksbeyond.com: the website forwards the portal's
 * paths to this app and signs the visitor's address with PORTAL_PROXY_SECRET (shared by both
 * projects only). A forwarded address is trusted only with a valid, fresh signature; otherwise the
 * address this app sees directly is used. Whatever a browser sends in these headers is discarded.
 * Keep in step with the website's src/lib/portal-proxy.ts.
 */
export const FORWARDED_IP = "x-wb-forwarded-ip";
export const FORWARDED_AT = "x-wb-forwarded-at";
export const FORWARDED_SIG = "x-wb-forwarded-sig";
/** Set by the portal's own proxy on every request; the only header the app reads the IP from. */
export const CLIENT_IP = "x-wb-client-ip";

const MAX_AGE_MS = 120_000;
const enc = new TextEncoder();

async function hmac(secret: string, text: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return Buffer.from(sig).toString("base64url");
}

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const VALID_IP = /^[0-9a-fA-F:.]{2,45}$/;

/** The forwarded address when its signature is valid and fresh, else null. */
export async function verifiedForwardedIp(h: Headers, secret = process.env.PORTAL_PROXY_SECRET, now = Date.now()) {
  if (!secret || secret.length < 32) return null;
  const ip = h.get(FORWARDED_IP)?.trim() ?? "";
  const at = h.get(FORWARDED_AT)?.trim() ?? "";
  const sig = h.get(FORWARDED_SIG)?.trim() ?? "";
  if (!VALID_IP.test(ip) || !/^\d{10,16}$/.test(at) || !sig) return null;
  if (Math.abs(now - Number(at)) > MAX_AGE_MS) return null;
  return same(await hmac(secret, `${ip}|${at}`), sig) ? ip : null;
}

/** The address this app sees directly: the first X-Forwarded-For entry its own host set, or X-Real-IP. */
export function directIp(h: Headers) {
  const first = (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "";
  if (VALID_IP.test(first)) return first;
  const real = h.get("x-real-ip")?.trim() ?? "";
  return VALID_IP.test(real) ? real : null;
}

/** Used by the website side and by tests: the three headers for an address. */
export async function signForwardedIp(ip: string, secret: string, now = Date.now()) {
  const at = String(now);
  return { [FORWARDED_IP]: ip, [FORWARDED_AT]: at, [FORWARDED_SIG]: await hmac(secret, `${ip}|${at}`) };
}
