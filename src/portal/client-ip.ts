/**
 * The visitor's IP address, for rate limits and the audit log. The portal is served by the same app as
 * the website, so the address comes from the host itself (on Vercel, X-Forwarded-For is set by Vercel
 * and cannot be supplied by the browser). src/proxy.ts settles it once per request in CLIENT_IP, after
 * removing any copy a browser sent; the app reads only that header.
 */
export const CLIENT_IP = "x-wb-client-ip";

const VALID_IP = /^[0-9a-fA-F:.]{2,45}$/;

/** The first X-Forwarded-For entry the host set, or X-Real-IP. */
export function directIp(h: Headers) {
  const first = (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "";
  if (VALID_IP.test(first)) return first;
  const real = h.get("x-real-ip")?.trim() ?? "";
  return VALID_IP.test(real) ? real : null;
}
