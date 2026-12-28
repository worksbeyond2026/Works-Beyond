import { AppError } from "@/portal/server/errors";
import { limitByIp } from "@/portal/server/rate-limit";
import { openLink } from "@/portal/server/links/service";
import { fileForLink } from "@/portal/server/files/service";

export const runtime = "nodejs";

/** A file opened through a client link. The link is checked on every download, and the file must still be that client's. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await limitByIp("link-file", 60, 600))) return new Response("Too many requests. Try again in a few minutes.", { status: 429 });
  try {
    const link = await openLink(token, { count: false });
    if (link.purpose !== "FILE" || link.state !== "open") return new Response("This link no longer works.", { status: 404 });
    const f = await fileForLink(link.targetId, link.clientId, new URL(req.url).searchParams.get("inline") === "1");
    if (f.kind === "redirect") return new Response(null, { status: 302, headers: { location: f.url, "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
    const safe = f.filename.replace(/["\\\r\n]/g, "_");
    return new Response(Buffer.from(f.bytes), {
      headers: {
        "content-type": f.contentType, "content-length": String(f.bytes.byteLength),
        "content-disposition": `${f.inline ? "inline" : "attachment"}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
        "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox", "cross-origin-resource-policy": "same-origin",
      },
    });
  } catch (e) {
    if (e instanceof AppError) return new Response("This link does not work.", { status: 404 });
    throw e;
  }
}
