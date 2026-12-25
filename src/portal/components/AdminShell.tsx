import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/portal/server/db";
import { Logo } from "./ui";
import { SignOutButton } from "./SignOutButton";
import { NavLink } from "./NavLink";
import { UnreadBadge } from "./UnreadBadge";

const NAV = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/clients", label: "Clients" },
  { href: "/admin/projects", label: "Projects" },
  { href: "/admin/offers", label: "Proposals" },
  { href: "/admin/meetings", label: "Meetings" },
  { href: "/admin/documents", label: "Documents" },
  { href: "/admin/signatures", label: "Signatures" },
  { href: "/admin/deliverables", label: "Deliverables" },
  { href: "/admin/support", label: "Support" },
  { href: "/admin/invoices", label: "Invoices" },
  { href: "/admin/retainers", label: "Retainers" },
  { href: "/admin/care", label: "Website care" },
  { href: "/admin/renewals", label: "Renewals" },
  { href: "/admin/services", label: "Services" },
  { href: "/admin/notifications", label: "Notifications" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/security", label: "Security" },
  { href: "/admin/activity", label: "Activity log" },
  { href: "/admin/system", label: "System" },
];

export async function AdminShell({ userId, name, children }: { userId: string; name: string; children: ReactNode }) {
  const unread = await db.notification.count({ where: { userId, readAt: null } });
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]">
      <aside className="card-dark !rounded-none lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:!rounded-r-[2rem]">
        <div className="flex items-center justify-between gap-4 px-5 py-4 lg:block lg:px-7 lg:py-8">
          <Link href="/admin" aria-label="Admin overview"><Logo tone="dark" className="h-9 w-auto lg:h-11" /></Link>
          <p className="hidden text-xs font-semibold uppercase tracking-[.16em] text-orange lg:mt-3 lg:block">Admin panel</p>
        </div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:grid lg:min-h-0 lg:flex-1 lg:content-start lg:gap-0.5 lg:overflow-y-auto lg:px-4">
          {NAV.map((n) => (
            <NavLink key={n.href} href={n.href} exact={n.exact} className="flex shrink-0 items-center justify-between gap-3 rounded-full px-4 py-2.5 text-[.95rem] lg:py-2 font-medium text-mist transition-colors hover:bg-white/[.07] hover:text-white" activeClassName="!bg-white/[.1] !text-white">
              <span>{n.label}</span>
              {n.href === "/admin/notifications" ? <UnreadBadge initial={unread} /> : null}
            </NavLink>
          ))}
        </nav>
        <div className="hidden border-t border-white/10 px-7 py-6 lg:block">
          <p className="text-sm text-mist">Signed in as</p>
          <p className="mt-1 font-semibold text-white">{name}</p>
          <div className="mt-4"><SignOutButton to="/admin/sign-in" className="btn btn-sm bg-white/[.08] text-white hover:bg-white/[.14]" /></div>
        </div>
      </aside>
      <main id="main" className="mx-auto w-full max-w-[78rem] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">{children}</main>
    </div>
  );
}
