import type { Metadata } from "next";
import { requireClient } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { formatDate } from "@/portal/components/ui";
import { SignOutButton } from "@/portal/components/SignOutButton";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const me = await requireClient();
  const contact = await db.clientContact.findUnique({ where: { id: me.contactId }, select: { name: true, email: true, phone: true, designation: true, activatedAt: true } });
  const sessions = await db.session.count({ where: { userId: me.userId, expiresAt: { gt: new Date() } } });
  return (
    <>
      <p className="eyebrow">Account</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Your account</h1>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="card p-6 md:p-8">
          <dl className="grid gap-5">
            {[["Name", contact?.name], ["Email", contact?.email], ["Phone", contact?.phone], ["Designation", contact?.designation], ["Portal activated", contact?.activatedAt ? formatDate(contact.activatedAt) : null]].map(([k, v]) => (
              <div key={k}><dt className="text-sm text-slate">{k}</dt><dd className="mt-1 font-medium">{v || <span className="text-mist">Not added</span>}</dd></div>
            ))}
          </dl>
        </section>
        <section className="card p-6 md:p-8">
          <h2 className="text-lg font-semibold">Sign in and security</h2>
          <p className="mt-2 text-slate">There is no password to remember. Each sign in uses a one time code sent to your email, valid for 10 minutes. You are signed in on {sessions} device{sessions === 1 ? "" : "s"}.</p>
          <p className="mt-3 text-slate">If you did not sign in on a device, sign out and tell us at <a href="mailto:hello@worksbeyond.com" className="font-semibold text-ember hover:underline">hello@worksbeyond.com</a>.</p>
          <div className="mt-5"><SignOutButton to="/sign-in" className="btn btn-dark" /></div>
        </section>
      </div>
    </>
  );
}
