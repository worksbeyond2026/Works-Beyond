import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/portal/server/db";
import { Logo } from "./ui";
import { SignOutButton } from "./SignOutButton";
import { NavLink } from "./NavLink";
import { UnreadBadge } from "./UnreadBadge";
import { MobileNav } from "./MobileNav";
import { Icon, type IconName } from "./icons";

type Item = { href: string; label: string; icon: IconName; exact?: boolean };
const NAV: { group: string | null; items: Item[] }[] = [
  { group: null, items: [{ href: "/admin", label: "Overview", icon: "overview", exact: true }] },
  { group: "Clients and work", items: [
    { href: "/admin/clients", label: "Clients", icon: "clients" },
    { href: "/admin/projects", label: "Projects", icon: "projects" },
    { href: "/admin/offers", label: "Proposals", icon: "proposals" },
    { href: "/admin/meetings", label: "Meetings", icon: "meetings" },
    { href: "/admin/documents", label: "Documents", icon: "documents" },
    { href: "/admin/signatures", label: "Signatures", icon: "signatures" },
    { href: "/admin/deliverables", label: "Deliverables", icon: "deliverables" },
    { href: "/admin/support", label: "Support", icon: "support" },
  ] },
  { group: "Money", items: [
    { href: "/admin/invoices", label: "Invoices", icon: "invoices" },
    { href: "/admin/retainers", label: "Retainers", icon: "retainers" },
  ] },
  { group: "Care", items: [
    { href: "/admin/care", label: "Website care", icon: "care" },
    { href: "/admin/renewals", label: "Renewals", icon: "renewals" },
  ] },
  { group: "Workspace", items: [
    { href: "/admin/services", label: "Services", icon: "services" },
    { href: "/admin/notifications", label: "Notifications", icon: "notifications" },
    { href: "/admin/settings", label: "Settings", icon: "settings" },
    { href: "/admin/security", label: "Security", icon: "security" },
    { href: "/admin/activity", label: "Activity log", icon: "activity" },
    { href: "/admin/system", label: "System", icon: "system" },
  ] },
];

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "A";

function Sidebar({ name, unread }: { name: string; unread: number }) {
  return (
    <>
      <div className="px-6 pb-6 pt-7">
        <Link href="/admin" aria-label="Admin overview" className="inline-block"><Logo tone="dark" className="h-10 w-auto" /></Link>
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/[.06] px-2.5 py-1 text-[.65rem] font-bold uppercase tracking-[.16em] text-orange ring-1 ring-white/10">
          <span className="h-1.5 w-1.5 rounded-full bg-orange shadow-[0_0_8px_rgb(242_82_29/.9)]" />Admin panel
        </p>
      </div>
      <nav aria-label="Admin" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/.15)_transparent]">
        {NAV.map((g) => (
          <div key={g.group ?? "main"} className="mb-4">
            {g.group ? <p className="mb-1.5 px-3 text-[.66rem] font-bold uppercase tracking-[.16em] text-[#5c5c63]">{g.group}</p> : null}
            <div className="grid gap-0.5">
              {g.items.map((n) => (
                <NavLink key={n.href} href={n.href} exact={n.exact} className="side-link" activeClassName="">
                  <Icon name={n.icon} className="h-[1.15rem] w-[1.15rem]" />
                  <span className="flex-1">{n.label}</span>
                  {n.href === "/admin/notifications" ? <UnreadBadge initial={unread} /> : null}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="m-3 mt-0 flex items-center gap-3 rounded-2xl bg-white/[.04] p-3 ring-1 ring-white/[.07]">
        <span aria-hidden className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-gradient-to-br from-[#ff8a57] to-orange text-sm font-bold text-white shadow-[inset_0_1px_0_rgb(255_255_255/.3)]">{initials(name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-white">{name}</span>
          <span className="block text-xs text-mist">Administrator</span>
        </span>
        <SignOutButton to="/admin/sign-in" className="btn btn-sm !min-h-8 !px-2.5 bg-white/[.07] text-xs text-white hover:bg-white/[.14]" />
      </div>
    </>
  );
}

export async function AdminShell({ userId, name, children }: { userId: string; name: string; children: ReactNode }) {
  const unread = await db.notification.count({ where: { userId, readAt: null } });
  const today = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <aside className="sidebar hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <Sidebar name={name} unread={unread} />
      </aside>
      <header className="sidebar sticky top-0 z-40 flex items-center justify-between gap-3 px-4 py-3 lg:hidden">
        <Link href="/admin" aria-label="Admin overview"><Logo tone="dark" className="h-8 w-auto" /></Link>
        <div className="flex items-center gap-2">
          <Link href="/admin/notifications" aria-label="Notifications" className="relative grid h-10 w-10 place-items-center rounded-xl text-white ring-1 ring-white/15 hover:bg-white/10">
            <Icon name="notifications" />
            {unread ? <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-orange ring-2 ring-[#111113]" /> : null}
          </Link>
          <MobileNav><div className="flex min-h-0 flex-1 flex-col pt-2"><Sidebar name={name} unread={unread} /></div></MobileNav>
        </div>
      </header>
      <div className="min-w-0">
        <div className="sticky top-0 z-30 hidden border-b border-line bg-canvas/80 backdrop-blur-xl lg:block">
          <div className="mx-auto flex h-16 w-full max-w-[80rem] items-center justify-between gap-4 px-10">
            <p className="text-sm text-slate"><span className="font-semibold text-ink">{today}</span></p>
            <div className="flex items-center gap-2">
              <Link href="/admin/clients/new" className="btn btn-light btn-sm"><Icon name="plus" className="h-4 w-4" />Client</Link>
              <Link href="/admin/invoices/new" className="btn btn-light btn-sm"><Icon name="plus" className="h-4 w-4" />Invoice</Link>
              <Link href="/admin/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative ml-1 grid h-9 w-9 place-items-center rounded-xl bg-white text-ink shadow-[0_0_0_1px_rgb(13_13_15/.1),0_1px_2px_rgb(13_13_15/.05)] hover:bg-[#fafaf9]">
                <Icon name="notifications" className="h-[1.1rem] w-[1.1rem]" />
                {unread ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-orange px-1 text-[.6rem] font-bold text-white ring-2 ring-canvas">{unread > 9 ? "9+" : unread}</span> : null}
              </Link>
            </div>
          </div>
        </div>
        <main id="main" className="rise mx-auto w-full max-w-[80rem] px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
