import { getActor } from "@/portal/server/auth/session";
import { fileForDownload } from "@/portal/server/files/service";
import { AppError } from "@/portal/server/errors";

export const runtime = "nodejs";

/** Every download is authorized against the signed in user; R2 files get a 60 second link. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) return new Response("Please sign in.", { status: 401 });
  try {
    const f = await fileForDownload(actor, id.slice(0, 40), new URL(req.url).searchParams.get("inline") === "1");
    if (f.kind === "redirect") return new Response(null, { status: 302, headers: { location: f.url, "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
    const safe = f.filename.replace(/["\\\r\n]/g, "_");
    return new Response(Buffer.from(f.bytes), {
      headers: {
        "content-type": f.contentType, "content-length": String(f.bytes.byteLength),
        "content-disposition": `${f.inline ? "inline" : "attachment"}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
        "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox", "cross-origin-resource-policy": "same-origin",
      },
    });
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found.", { status: 404 });
    throw e;
  }
}
