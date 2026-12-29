/* eslint-disable @next/next/no-img-element -- the brand mark is a vector */
import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { db } from "@/portal/server/db";
import { Logo } from "./ui";
import { SignOutButton } from "./SignOutButton";
import { NavLink } from "./NavLink";
import { UnreadBadge } from "./UnreadBadge";
import { MobileNav } from "./MobileNav";
import { SidebarToggle } from "./SidebarToggle";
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

function Sidebar({ name, unread, collapsed, drawer = false }: { name: string; unread: number; collapsed: boolean; drawer?: boolean }) {
  return (
    <>
      <div className="side-head flex items-center justify-between gap-2 px-5 pb-5 pt-6">
        <Link href="/admin" aria-label="Admin overview" className="min-w-0">
          <Logo tone="dark" className="side-hide h-9 w-auto" />
          <img src="/portal-assets/brand/favicon.svg" alt="" width={36} height={36} className="side-show h-9 w-9 rounded-xl" />
        </Link>
        {drawer ? null : <SidebarToggle initial={collapsed} />}
      </div>
      <nav aria-label="Admin" className="side-nav min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3 [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/.12)_transparent]">
        {NAV.map((g) => (
          <div key={g.group ?? "main"} className="mb-3">
            {g.group ? <p className="side-hide mb-1 px-3 pt-1 text-[.64rem] font-bold uppercase tracking-[.16em] text-[#5c5c63]">{g.group}</p> : null}
            {g.group ? <span aria-hidden className="side-show mx-auto my-2 h-px w-6 bg-white/10" /> : null}
            <div className="grid gap-0.5">
              {g.items.map((n) => (
                <NavLink key={n.href} href={n.href} exact={n.exact} className="side-link" activeClassName="" title={n.label}>
                  <Icon name={n.icon} className="h-[1.1rem] w-[1.1rem]" />
                  <span className="side-hide flex-1 truncate">{n.label}</span>
                  {n.href === "/admin/notifications" ? <span className="side-hide"><UnreadBadge initial={unread} /></span> : null}
                  {n.href === "/admin/notifications" && unread ? <span aria-hidden className="side-show absolute right-2 top-1.5 h-2 w-2 rounded-full bg-orange ring-2 ring-[#111113]" /> : null}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="side-user m-3 mt-1 flex items-center gap-3 rounded-2xl bg-white/[.04] p-2.5 ring-1 ring-white/[.07]">
        <span aria-hidden className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-gradient-to-br from-[#ff8a57] to-orange text-sm font-bold text-white shadow-[inset_0_1px_0_rgb(255_255_255/.3)]">{initials(name)}</span>
        <span className="side-hide min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-white">{name}</span>
          <span className="block text-xs text-mist">Administrator</span>
        </span>
        <SignOutButton to="/admin/sign-in" iconOnly className="grid h-8 w-8 flex-none place-items-center rounded-lg text-mist transition-colors hover:bg-white/10 hover:text-white" />
      </div>
    </>
  );
}

export async function AdminShell({ userId, name, children }: { userId: string; name: string; children: ReactNode }) {
  const [unread, jar] = await Promise.all([db.notification.count({ where: { userId, readAt: null } }), cookies()]);
  const collapsed = jar.get("wb_sidebar")?.value === "collapsed";
  const today = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  return (
    <div className="admin-shell" data-collapsed={collapsed}>
      <aside className="sidebar hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <Sidebar name={name} unread={unread} collapsed={collapsed} />
      </aside>
      <header className="sidebar sticky top-0 z-40 flex items-center justify-between gap-3 px-4 py-2.5 lg:hidden">
        <Link href="/admin" aria-label="Admin overview"><Logo tone="dark" className="h-8 w-auto" /></Link>
        <div className="flex items-center gap-2">
          <Link href="/admin/notifications" aria-label="Notifications" className="relative grid h-10 w-10 place-items-center rounded-xl text-white ring-1 ring-white/15 hover:bg-white/10">
            <Icon name="notifications" />
            {unread ? <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-orange ring-2 ring-[#111113]" /> : null}
          </Link>
          <MobileNav><div className="flex min-h-0 flex-1 flex-col pt-2"><Sidebar name={name} unread={unread} collapsed={false} drawer /></div></MobileNav>
        </div>
      </header>
      <div className="min-w-0">
        <div className="sticky top-0 z-30 hidden border-b border-line bg-canvas/85 backdrop-blur-xl lg:block">
          <div className="mx-auto flex h-14 w-full max-w-[84rem] items-center justify-between gap-4 px-8">
            <p className="flex items-center gap-2 text-sm text-slate"><Icon name="meetings" className="h-4 w-4 text-mist" /><span className="font-medium text-ink">{today}</span></p>
            <div className="flex items-center gap-2">
              <Link href="/admin/clients/new" className="btn btn-light btn-sm"><Icon name="plus" className="h-4 w-4" />Client</Link>
              <Link href="/admin/invoices/new" className="btn btn-light btn-sm"><Icon name="plus" className="h-4 w-4" />Invoice</Link>
              <Link href="/admin/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative ml-1 grid h-9 w-9 place-items-center rounded-xl bg-white text-ink shadow-[0_0_0_1px_rgb(13_13_15/.1),0_1px_2px_rgb(13_13_15/.05)] hover:bg-[#fafaf9]">
                <Icon name="notifications" className="h-[1.05rem] w-[1.05rem]" />
                {unread ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-orange px-1 text-[.6rem] font-bold text-white ring-2 ring-canvas">{unread > 9 ? "9+" : unread}</span> : null}
              </Link>
            </div>
          </div>
        </div>
        <main id="main" className="rise mx-auto w-full max-w-[84rem] px-4 pb-12 pt-6 sm:px-6 lg:px-8 lg:pt-7">{children}</main>
      </div>
    </div>
  );
}
