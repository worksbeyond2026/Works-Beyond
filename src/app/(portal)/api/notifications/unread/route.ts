import { getActor } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";

/** Unread count for the signed-in user (admin or client). Polled by the header badge. */
export async function GET() {
  const actor = await getActor();
  if (!actor?.userId) return Response.json({ unread: 0 }, { status: 401, headers: { "cache-control": "no-store" } });
  const unread = await db.notification.count({ where: { userId: actor.userId, readAt: null } });
  return Response.json({ unread }, { headers: { "cache-control": "no-store" } });
}
