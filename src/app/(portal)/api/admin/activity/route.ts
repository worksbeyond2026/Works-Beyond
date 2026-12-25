import { getActor } from "@/portal/server/auth/session";
import { exportActivity } from "@/portal/server/system/service";
import { limit } from "@/portal/server/rate-limit";
import { XLSX_TYPE } from "@/portal/server/xlsx";

/** Excel export of the activity log for the owner. Same filters as the Activity page. */
export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor || actor.role !== "ADMIN") return new Response("Not found.", { status: 404 });
  if (!(await limit(`activity-export:${actor.userId}`, 10, 3600))) return new Response("Too many exports. Try again later.", { status: 429 });
  const q = new URL(req.url).searchParams;
  const role = q.get("role");
  const buf = await exportActivity(actor, {
    clientId: q.get("client")?.slice(0, 40) || undefined, entityType: q.get("type") || undefined, action: q.get("action") || undefined,
    role: role === "ADMIN" || role === "CLIENT" || role === "SYSTEM" ? role : undefined, from: q.get("from") || undefined, to: q.get("to") || undefined,
  });
  return new Response(new Uint8Array(buf), { headers: { "content-type": XLSX_TYPE, "content-disposition": `attachment; filename="works-beyond-activity-${new Date().toISOString().slice(0, 10)}.xlsx"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
