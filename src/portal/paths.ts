/**
 * The admin panel and client link addresses on www.worksbeyond.com (there is no client portal any more). The portal lives in the same app as the website
 * (src/app/(portal), code in src/portal) but has its own root layout, security headers and front door.
 * Keep the lists in step with the folders in src/app/(portal).
 */
export const PORTAL_PAGE_PREFIXES = ["/admin", "/verify", "/l"];
export const PORTAL_API = ["admin", "auth", "documents", "files", "health", "jobs", "links", "meetings", "notifications", "payments", "settings", "signatures", "uploads", "webhooks"];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
export const isPortalPath = (path: string) =>
  PORTAL_PAGE_PREFIXES.some((p) => under(path, p)) || PORTAL_API.some((p) => under(path, `/api/${p}`));

/** For next.config headers: a path pattern matching every portal address (pages and API). */
export const PORTAL_SOURCE = `(?:${PORTAL_PAGE_PREFIXES.map((p) => p.slice(1)).join("|")}|api/(?:${PORTAL_API.join("|")}))(?:/.*)?`;

/**
 * The portal answers only where it is configured (a database and a sign-in secret). Elsewhere, such as a
 * website deployment without the portal's settings, its addresses are an ordinary 404.
 */
export const portalConfigured = () => Boolean(process.env.DATABASE_URL && (process.env.BETTER_AUTH_SECRET ?? "").length >= 32);
