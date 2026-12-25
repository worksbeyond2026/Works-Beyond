import { log } from "@/portal/server/log";
import { getActor } from "@/portal/server/auth/session";
import { getPdfForDownload } from "@/portal/server/documents/service";
import { AppError } from "@/portal/server/errors";
import { IntegrityError } from "@/portal/server/storage";
import { limit } from "@/portal/server/rate-limit";

/**
 * Downloads a stored PDF. Authorization happens in getPdfForDownload: admins any version,
 * clients only the shared version of their own documents. The stored file is served as is,
 * never regenerated, and its SHA-256 is checked on every read.
 */
export async function GET(req: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  const actor = await getActor();
  if (!actor) return new Response("Please sign in.", { status: 401 });
  if (!(await limit(`pdf:${actor.userId}`, 60, 60))) return new Response("Too many downloads. Try again in a minute.", { status: 429 });
  try {
    const f = await getPdfForDownload(actor, versionId.slice(0, 40));
    const inline = new URL(req.url).searchParams.get("view") === "1";
    return new Response(Buffer.from(f.bytes), {
      headers: {
        "content-type": "application/pdf",
        "content-length": String(f.bytes.byteLength),
        "content-disposition": `${inline ? "inline" : "attachment"}; filename="${f.filename.replace(/[^\w.-]/g, "_")}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        etag: `"${f.sha256}"`,
        "x-content-sha256": f.sha256,
      },
    });
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) return new Response("Not found.", { status: 404 });
    if (e instanceof IntegrityError) {
      log("error", "files.integrity_failed", { versionId });
      return new Response("This file failed its integrity check. Please contact us.", { status: 500 });
    }
    throw e;
  }
}
