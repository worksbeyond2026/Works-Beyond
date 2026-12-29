import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { db } from "../db";
import type { AdminActor } from "./policy";

/**
 * Resolves the signed-in admin from the session cookie, re-checking the database on every request so
 * a disabled account loses access immediately. Cached per request. Clients never sign in: they use links.
 * Includes an admin who has not set up two factor yet, for the setup page only.
 */
const resolveAdmin = cache(async (): Promise<(AdminActor & { twoFactorEnabled: boolean; sessionId: string }) | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true, name: true, email: true, role: true, status: true, twoFactorEnabled: true,
    },
  });
  if (!user || user.status !== "ACTIVE") return null;
  const base = { userId: user.id, name: user.name, email: user.email, twoFactorEnabled: Boolean(user.twoFactorEnabled), sessionId: session.session.id };
  return user.role === "ADMIN" ? { ...base, role: "ADMIN" } : null;
});

/**
 * The admin for actions, downloads and APIs: only once two factor is set up, the same rule as every
 * admin page, so a password alone never reaches client records.
 */
export const getActor = cache(async () => {
  const a = await resolveAdmin();
  return a?.twoFactorEnabled ? a : null;
});

/** For admin pages and actions. Admins without two-factor are sent to set it up first. */
export async function requireAdmin(opts: { allowWithout2fa?: boolean } = {}): Promise<AdminActor & { sessionId: string; twoFactorEnabled: boolean }> {
  const a = await resolveAdmin();
  if (!a || a.role !== "ADMIN") redirect("/admin/sign-in");
  if (!a.twoFactorEnabled && !opts.allowWithout2fa) redirect("/admin/setup-2fa");
  return a;
}

