"use server";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";

/**
 * Read, unread and dismissed for the signed in person's own notifications only. Dismissing hides an
 * alert; it never completes the renewal, payment or request it is about (those resolve it themselves).
 */
export async function notificationAction(id: string, op: "read" | "unread" | "dismiss" | "restore") {
  const actor = await getActor();
  if (!actor?.userId) return;
  const data = op === "read" ? { readAt: new Date() } : op === "unread" ? { readAt: null } : op === "dismiss" ? { dismissedAt: new Date(), readAt: new Date() } : { dismissedAt: null };
  await db.notification.updateMany({ where: { id, userId: actor.userId }, data });
  revalidatePath(actor.role === "ADMIN" ? "/admin" : "/portal", "layout");
}
