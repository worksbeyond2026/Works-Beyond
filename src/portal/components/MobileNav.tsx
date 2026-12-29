"use client";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

/** Phones and tablets: the sidebar opens as a drawer from the menu button and closes on navigation or Escape. */
export function MobileNav({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  // Close the drawer once the next page is showing (the effect only runs when the path changes).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("overflow-hidden");
    return () => { document.removeEventListener("keydown", onKey); document.body.classList.remove("overflow-hidden"); };
  }, [open]);
  return (
    <>
      <button type="button" className="grid h-10 w-10 place-items-center rounded-xl text-white ring-1 ring-white/15 hover:bg-white/10" aria-label="Open menu" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(true)}>
        <Icon name="menu" />
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div id="mobile-nav" className="sidebar rounded-r-3xl rise absolute inset-y-0 left-0 flex w-[min(19rem,86vw)] flex-col">
            <button type="button" aria-label="Close menu" className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-xl text-mist hover:bg-white/10 hover:text-white" onClick={() => setOpen(false)}><Icon name="close" /></button>
            {children}
          </div>
        </div>
      ) : null}
    </>
  );
}
