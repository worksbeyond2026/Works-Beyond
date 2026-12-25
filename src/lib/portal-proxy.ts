/**
 * The client portal is a separate app (website/portal) served on this domain: these paths are
 * forwarded to it when PORTAL_ORIGIN is set (for example https://wb-portal.vercel.app). Everything
 * else is the website. Keep the list in step with the portal's routes.
 *
 * The visitor's IP is signed with PORTAL_PROXY_SECRET (set in both projects only), because the portal
 * cannot see it directly behind this hop and uses it for login rate limits and its audit log.
 * Keep the signing in step with the portal's src/client-ip.ts.
 */
const PAGE_PREFIXES = ["/admin", "/portal", "/portal-assets", "/sign-in", "/invite", "/verify"];
const API_PREFIXES = ["admin", "auth", "documents", "files", "health", "jobs", "meetings", "notifications", "payments", "settings", "signatures", "uploads", "webhooks"].map((p) => `/api/${p}`);

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
export const isPortalPath = (path: string) => [...PAGE_PREFIXES, ...API_PREFIXES].some((p) => under(path, p));

export function portalOrigin() {
  try {
    const u = new URL(process.env.PORTAL_ORIGIN ?? "");
    return u.protocol === "https:" || u.hostname === "localhost" || u.hostname === "127.0.0.1" ? u.origin : null;
  } catch {
    return null;
  }
}

/** Path patterns for next.config headers: the website's own security headers skip portal pages. */
export const PORTAL_SOURCE_EXCLUSION = "admin|portal|sign-in|invite|verify|api/(?:admin|auth|documents|files|health|jobs|meetings|notifications|payments|settings|signatures|uploads|webhooks)";

const enc = new TextEncoder();
const VALID_IP = /^[0-9a-fA-F:.]{2,45}$/;

export async function forwardedIpHeaders(h: Headers, secret = process.env.PORTAL_PROXY_SECRET) {
  const first = (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "";
  const ip = VALID_IP.test(first) ? first : (h.get("x-real-ip")?.trim() ?? "");
  if (!secret || secret.length < 32 || !VALID_IP.test(ip)) return null;
  const at = String(Date.now());
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, enc.encode(`${ip}|${at}`))).toString("base64url");
  return { "x-wb-forwarded-ip": ip, "x-wb-forwarded-at": at, "x-wb-forwarded-sig": sig };
}
