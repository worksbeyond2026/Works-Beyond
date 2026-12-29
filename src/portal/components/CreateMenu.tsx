"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";

const ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: "/admin/clients/new", label: "Register a client", icon: "clients" },
  { href: "/admin/projects/new", label: "New project", icon: "projects" },
  { href: "/admin/offers/new", label: "New proposal or quotation", icon: "proposals" },
  { href: "/admin/invoices/new", label: "New invoice", icon: "invoices" },
  { href: "/admin/meetings/new", label: "Schedule a meeting", icon: "meetings" },
];

/** The sidebar's Create button: a short menu of the things made most often. Closes on choice, outside click, Escape or page change. */
export function CreateMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- close once the next page shows
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div ref={box} className="side-create relative px-3 pb-3">
      <button type="button" className="side-create-btn" aria-expanded={open} aria-haspopup="menu" aria-controls="create-menu" title="Create" onClick={() => setOpen((v) => !v)}>
        <span className="grid h-6 w-6 flex-none place-items-center rounded-lg bg-white/20"><Icon name="plus" className="h-4 w-4" /></span>
        <span className="side-hide flex-1 text-left">Create</span>
        <span aria-hidden className={`side-hide text-white/70 transition-transform ${open ? "rotate-180" : ""}`}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
        </span>
      </button>
      {open ? (
        <div id="create-menu" role="menu" aria-label="Create" className="side-create-menu rise">
          {ITEMS.map((i) => (
            <Link key={i.href} href={i.href} role="menuitem" className="side-create-item" onClick={() => setOpen(false)}>
              <span className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-[#fff1ea] text-ember"><Icon name={i.icon} className="h-4 w-4" /></span>
              {i.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
