import { getActor } from "@/portal/server/auth/session";
import { getSignedPdf } from "@/portal/server/signatures/service";
import { AppError } from "@/portal/server/errors";
import { IntegrityError } from "@/portal/server/storage";
import { limit } from "@/portal/server/rate-limit";

/** The final signed PDF. Admins, and contacts of the client it belongs to. Checked against its SHA-256 on every read. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) return new Response("Please sign in.", { status: 401 });
  if (!(await limit(`pdf:${actor.userId}`, 60, 60))) return new Response("Too many downloads. Try again in a minute.", { status: 429 });
  try {
    const f = await getSignedPdf(actor, id.slice(0, 40));
    const inline = new URL(req.url).searchParams.get("view") === "1";
    return new Response(Buffer.from(f.bytes), {
      headers: {
        "content-type": "application/pdf",
        "content-length": String(f.bytes.byteLength),
        "content-disposition": `${inline ? "inline" : "attachment"}; filename="${f.filename.replace(/[^\w.-]/g, "_")}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "x-content-sha256": f.sha256,
      },
    });
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) return new Response("Not found.", { status: 404 });
    if (e instanceof IntegrityError) return new Response("This file failed its integrity check. Please contact us.", { status: 500 });
    throw e;
  }
}
