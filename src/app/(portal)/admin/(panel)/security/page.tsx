import type { Metadata } from "next";
import { requireAdmin } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { PageHead, formatDate } from "@/portal/components/ui";
import { ChangePassword, RevokeOthers } from "./SecurityControls";

export const metadata: Metadata = { title: "Security" };

function device(ua: string | null) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return [browser, os].filter(Boolean).join(" on ");
}

export default async function SecurityPage() {
  const admin = await requireAdmin();
  const sessions = await db.session.findMany({ where: { userId: admin.userId, expiresAt: { gt: new Date() } }, orderBy: { updatedAt: "desc" }, select: { id: true, ipAddress: true, userAgent: true, createdAt: true, updatedAt: true } });
  return (
    <>
      <PageHead eyebrow="Security" title="Your account security" intro="Two factor sign in is on. Sessions last 7 days and sensitive changes ask for a recent sign in." />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-6 md:p-8" aria-labelledby="sessions-h">
          <h2 id="sessions-h" className="text-xl font-semibold">Signed in devices</h2>
          <ul className="mt-5 grid gap-3">
            {sessions.map((s) => (
              <li key={s.id} className="rounded-2xl bg-panel p-4">
                <p className="font-semibold">{device(s.userAgent)}{s.id === admin.sessionId ? <span className="ml-2 text-xs font-bold uppercase tracking-wider text-ember">This device</span> : null}</p>
                <p className="text-sm text-slate">Signed in {formatDate(s.createdAt, true)} · last active {formatDate(s.updatedAt, true)}{s.ipAddress ? ` · ${s.ipAddress}` : ""}</p>
              </li>
            ))}
          </ul>
          {sessions.length > 1 ? <RevokeOthers /> : null}
        </section>
        <section className="card p-6 md:p-8" aria-labelledby="pw-h">
          <h2 id="pw-h" className="text-xl font-semibold">Change password</h2>
          <p className="mt-1 text-sm text-slate">Changing it signs you out on every other device.</p>
          <ChangePassword />
        </section>
      </div>
    </>
  );
}
