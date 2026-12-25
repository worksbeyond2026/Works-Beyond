import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./ui";
import { NavLink } from "./NavLink";
import { SignOutButton } from "./SignOutButton";
import { UnreadBadge } from "./UnreadBadge";

const NAV = [
  { href: "/portal", label: "Home", exact: true },
  { href: "/portal/onboarding", label: "Onboarding" },
  { href: "/portal/projects", label: "Projects" },
  { href: "/portal/deliverables", label: "Deliverables" },
  { href: "/portal/offers", label: "Proposals" },
  { href: "/portal/meetings", label: "Meetings" },
  { href: "/portal/signatures", label: "Signatures" },
  { href: "/portal/invoices", label: "Invoices" },
  { href: "/portal/retainers", label: "Monthly services" },
  { href: "/portal/care", label: "Website care" },
  { href: "/portal/documents", label: "Documents" },
  { href: "/portal/support", label: "Support" },
  { href: "/portal/notifications", label: "Notifications" },
  { href: "/portal/company", label: "Company" },
  { href: "/portal/account", label: "Account" },
];

export function PortalShell({ companyName, unread, children }: { companyName: string; unread: number; children: ReactNode }) {
  return (
    <div className="min-h-dvh px-3 pt-3 sm:px-4 sm:pt-4">
      <header className="card-dark mx-auto flex max-w-[72rem] flex-wrap items-center justify-between gap-3 !rounded-[2rem] px-4 py-3 sm:px-6">
        <Link href="/portal" aria-label="Portal home" className="flex items-center gap-4">
          <Logo tone="dark" className="h-8 w-auto sm:h-9" />
          <span className="hidden border-l border-white/15 pl-4 text-sm text-mist md:block">{companyName}</span>
        </Link>
        <nav aria-label="Portal" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto">
          {NAV.map((n) => (
            <NavLink key={n.href} href={n.href} exact={n.exact} className="flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-mist transition-colors hover:text-white" activeClassName="!bg-white/[.1] !text-white">
              {n.label}
              {n.href === "/portal/notifications" ? <UnreadBadge initial={unread} /> : null}
            </NavLink>
          ))}
        </nav>
        <SignOutButton to="/sign-in" className="btn btn-sm bg-white/[.08] text-white hover:bg-white/[.14]" />
      </header>
      <main id="main" className="mx-auto w-full max-w-[72rem] px-1 py-8 sm:py-12">{children}</main>
    </div>
  );
}
