import { getActor } from "@/portal/server/auth/session";
import { ownMeetingIcs } from "@/portal/server/meetings/service";
import { AppError } from "@/portal/server/errors";

/** "Add to calendar" file for a meeting. Clients only get their own client's meetings. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) return new Response("Please sign in.", { status: 401 });
  try {
    const f = await ownMeetingIcs(actor, id.slice(0, 40));
    return new Response(f.content, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${f.filename}"`, "cache-control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") return new Response("Not found.", { status: 404 });
    throw e;
  }
}
