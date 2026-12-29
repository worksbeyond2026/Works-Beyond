"use client";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, exact, className, activeClassName, title, children }: { href: string; exact?: boolean; className: string; activeClassName: string; title?: string; children: ReactNode }) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <Link href={href} title={title} aria-current={active ? "page" : undefined} className={`${className} ${active ? activeClassName : ""}`}>
      {children}
      <Pending />
    </Link>
  );
}

/** A small spinner on the link that was just clicked, shown until its page arrives. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span role="status" aria-label="Opening" className="nav-pending" /> : null;
}
