import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { db } from "../db";
import type { Actor, AdminActor, ClientActor } from "./policy";

/**
 * Resolves the signed-in actor from the session cookie, re-checking the database on every
 * request so a disabled account or contact loses access immediately. Cached per request.
 */
export const getActor = cache(async (): Promise<(Actor & { twoFactorEnabled: boolean; sessionId: string }) | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true, name: true, email: true, role: true, status: true, twoFactorEnabled: true,
      contact: { select: { id: true, clientId: true, status: true, client: { select: { status: true } } } },
    },
  });
  if (!user || user.status !== "ACTIVE") return null;
  const base = { userId: user.id, name: user.name, email: user.email, twoFactorEnabled: Boolean(user.twoFactorEnabled), sessionId: session.session.id };
  if (user.role === "ADMIN") return { ...base, role: "ADMIN" };
  const c = user.contact;
  if (!c || c.status !== "ACTIVE" || c.client.status === "ARCHIVED") return null;
  return { ...base, role: "CLIENT", clientId: c.clientId, contactId: c.id };
});

/** For admin pages and actions. Admins without two-factor are sent to set it up first. */
export async function requireAdmin(opts: { allowWithout2fa?: boolean } = {}): Promise<AdminActor & { sessionId: string; twoFactorEnabled: boolean }> {
  const a = await getActor();
  if (!a || a.role !== "ADMIN") redirect("/admin/sign-in");
  if (!a.twoFactorEnabled && !opts.allowWithout2fa) redirect("/admin/setup-2fa");
  return a;
}

/** For client portal pages and actions. */
export async function requireClient(): Promise<ClientActor & { userId: string; sessionId: string }> {
  const a = await getActor();
  if (!a || a.role !== "CLIENT" || !a.userId) redirect("/sign-in");
  return { ...a, userId: a.userId };
}
