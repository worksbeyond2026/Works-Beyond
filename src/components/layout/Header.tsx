"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { siteConfig, telHref, whatsappHref } from "@/config/site";
import { Logo } from "@/components/brand/Logo";
import { LogoMark } from "@/components/brand/LogoMark";
import { TLink } from "@/components/motion/PageTransition";
import { useLenis } from "@/components/motion/SmoothScroll";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/gsap";
import { Button } from "@/components/ui/Button";
import { WhatsAppIcon, MailIcon, PhoneIcon } from "@/components/ui/Icons";

/** The client portal on this domain (a separate app, so a full page load, not a client-side transition). */
const CLIENT_LOGIN = process.env.NEXT_PUBLIC_CLIENT_LOGIN === "1";

const MENU_NOTES: Record<string, string> = {
  "/": "Back to the start",
  "/work": "Websites we built",
  "/services": "Eight crafts",
  "/process": "Four clear stages",
  "/studio": "Who we are",
  "/about": "Who we are",
  "/insights": "Practical guides",
  "/contact": "Start a project",
};

function MenuArrow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7 17 17 7M8 7h9v9" />
    </svg>
  );
}

/** Dark glass bar: logo, links with a sliding highlight, and the primary action. */
export function Header() {
  const pathname = usePathname();
  const lenis = useLenis();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number; on: boolean }>({ x: 0, w: 0, on: false });

  const isActive = useCallback((href: string) => pathname === href || pathname.startsWith(`${href}/`), [pathname]);

  // The bar stays put while scrolling; it only firms up once the page has moved.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- close the menu when the route changes
  useEffect(() => setOpen(false), [pathname]);

  /** Move the highlight under a link (or back to the current page's link). */
  const moveTo = useCallback((el: HTMLElement | null) => {
    if (!el) { setPill((p) => ({ ...p, on: false })); return; }
    setPill({ x: el.offsetLeft, w: el.offsetWidth, on: true });
  }, []);
  const restPill = useCallback(() => {
    const active = listRef.current?.querySelector<HTMLElement>("[data-active='true']") ?? null;
    moveTo(active);
  }, [moveTo]);
  useLayoutEffect(() => {
    restPill();
    const onResize = () => restPill();
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(restPill);
    return () => window.removeEventListener("resize", onResize);
  }, [pathname, restPill]);

  useEffect(() => {
    if (open) lenis?.stop(); else lenis?.start();
    document.documentElement.style.overflow = open ? "hidden" : "";
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); toggleRef.current?.focus(); }
      if (e.key === "Tab" && menuRef.current) {
        const f = [toggleRef.current, ...menuRef.current.querySelectorAll<HTMLElement>("a, button")].filter(Boolean) as HTMLElement[];
        const first = f[0], lastEl = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
        else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    menuRef.current?.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKey);
  }, [open, lenis]);

  useGSAP(
    () => {
      const m = menuRef.current;
      if (!m) return;
      const items = m.querySelectorAll("[data-menu-item]");
      if (prefersReducedMotion()) { gsap.set(m, { autoAlpha: open ? 1 : 0 }); return; }
      if (open) {
        gsap.timeline()
          .set(m, { autoAlpha: 1 })
          .fromTo(m, { clipPath: "circle(0% at calc(100% - 2.6rem) 2.6rem)" }, { clipPath: "circle(150% at calc(100% - 2.6rem) 2.6rem)", duration: 0.8, ease: "expo.inOut" })
          .from(items, { y: 28, autoAlpha: 0, duration: 0.7, stagger: 0.05, ease: "expo.out" }, "-=0.4");
      } else {
        gsap.to(m, { clipPath: "circle(0% at calc(100% - 2.6rem) 2.6rem)", duration: 0.55, ease: "expo.inOut", onComplete: () => { gsap.set(m, { autoAlpha: 0 }); } });
      }
    },
    { dependencies: [open] },
  );

  const menuLinks = [{ href: "/", label: "Home" }, ...siteConfig.nav, { href: "/contact", label: "Contact" }];
  const wa = whatsappHref("Hi Works Beyond, I'd like to talk about a project.");
  const { phone, email } = siteConfig.contact;

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-[70] px-2.5 pt-2.5 md:px-6 md:pt-5">
        <div className={`nav-dark relative mx-auto flex h-14 max-w-[70rem] items-center justify-between gap-4 rounded-full pl-4 pr-1.5 md:h-16 md:pl-6 md:pr-2 ${scrolled || open ? "is-scrolled" : ""}`}>
          <span aria-hidden className="nav-glow pointer-events-none absolute inset-x-[14%] -bottom-px h-px" />

          <TLink href="/" className="relative shrink-0" aria-label="Works Beyond home">
            <Logo tone="dark" className="h-10 w-auto md:h-[3.15rem]" />
          </TLink>

          <nav aria-label="Primary" className="relative hidden lg:block">
            <ul ref={listRef} className="relative flex items-center text-[0.95rem] font-medium" onMouseLeave={restPill}>
              <span
                aria-hidden
                className="nav-pill pointer-events-none absolute inset-y-0 left-0 rounded-full transition-[transform,width,opacity] duration-500 ease-[cubic-bezier(.16,1,.3,1)]"
                style={{ width: pill.w, transform: `translateX(${pill.x}px)`, opacity: pill.on ? 1 : 0 }}
              />
              {siteConfig.nav.map((n) => {
                const active = isActive(n.href);
                return (
                  <li key={n.href} data-active={active} onMouseEnter={(e) => moveTo(e.currentTarget)} className="relative">
                    <TLink
                      href={n.href}
                      aria-current={active ? "page" : undefined}
                      onFocus={(e) => moveTo(e.currentTarget.parentElement)}
                      onBlur={restPill}
                      className={`relative flex items-center rounded-full px-[1.15rem] py-2.5 transition-colors duration-300 ${active ? "text-white" : "text-white/60 hover:text-white"}`}
                    >
                      <span aria-hidden className={`h-1.5 rounded-full bg-orange shadow-[0_0_10px_#f2521d] transition-[opacity,transform] duration-500 ${active ? "mr-2 w-1.5 scale-100 opacity-100" : "w-0 scale-0 opacity-0"}`} />
                      {n.label}
                    </TLink>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="relative flex items-center gap-2">
            {CLIENT_LOGIN ? <a href="/sign-in" className="hidden rounded-full px-4 py-2.5 text-white/60 transition-colors duration-300 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange lg:inline-flex">Client login</a> : null}
            <Button href="/contact" variant="orange" arrow className="hidden !min-h-11 !px-5 sm:inline-flex md:!min-h-12">Start a project</Button>
            <button
              ref={toggleRef}
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              className={`grid h-11 w-11 place-items-center rounded-full text-white transition-[background,box-shadow] duration-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange md:h-12 md:w-12 lg:hidden ${open ? "bg-[linear-gradient(180deg,#ff7a3d,#d93a0f)] shadow-[0_8px_24px_-8px_#f2521d]" : "bg-white/10 shadow-[inset_0_0_0_1px_rgb(255_255_255/.14),inset_0_1px_0_rgb(255_255_255/.12)] hover:bg-white/15"}`}
            >
              <span className="relative block h-3 w-[1.15rem]" aria-hidden>
                <span className={`absolute left-0 h-[1.5px] w-full rounded bg-current transition-all duration-500 ${open ? "top-[5px] rotate-45" : "top-0"}`} />
                <span className={`absolute right-0 h-[1.5px] rounded bg-current transition-all duration-500 ${open ? "top-[5px] w-full -rotate-45" : "top-[10px] w-[65%]"}`} />
              </span>
            </button>
          </div>
        </div>
      </header>

      <div
        id="site-menu"
        ref={menuRef}
        role="dialog"
        aria-modal="true"
        aria-label="Site menu"
        data-lenis-prevent
        aria-hidden={!open}
        className="menu-sheet invisible fixed inset-0 z-[65] overflow-y-auto overscroll-contain lg:hidden"
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <span className="absolute -right-[30%] -top-[12%] h-[55%] w-[110%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.55),rgb(242_82_29/.12)_55%,transparent)] blur-2xl" />
          <span className="absolute -bottom-[18%] -left-[30%] h-[45%] w-[100%] rounded-full bg-[radial-gradient(closest-side,rgb(255_122_61/.28),transparent)] blur-2xl" />
          <LogoMark tone="white" className="absolute -bottom-[6%] -right-[12%] w-[78%] max-w-[26rem] opacity-[.05]" />
        </div>

        <div className="relative mx-auto flex min-h-full max-w-[40rem] flex-col px-5 pb-6 pt-[calc(var(--header-h)+1.75rem)] md:px-10 md:pt-[calc(var(--header-h)+3rem)]">
          <p data-menu-item className="text-[.72rem] font-semibold uppercase tracking-[.22em] text-orange-2">Menu</p>

          <nav aria-label="Menu" className="mt-3">
            <ul className="divide-y divide-white/[.07] border-y border-white/[.07]">
              {menuLinks.map((n) => {
                const active = n.href === "/" ? pathname === "/" : isActive(n.href);
                return (
                  <li key={n.href} data-menu-item>
                    <TLink
                      href={n.href}
                      tabIndex={open ? 0 : -1}
                      aria-current={active ? "page" : undefined}
                      className="group flex items-center justify-between gap-4 py-[clamp(.7rem,1.9svh,1.05rem)]"
                    >
                      <span className="flex items-center gap-3">
                        <span aria-hidden className={`h-2 w-2 rounded-full transition-all duration-500 ${active ? "bg-orange shadow-[0_0_12px_#f2521d]" : "bg-white/15 group-hover:bg-white/40"}`} />
                        <span className={`text-[clamp(1.6rem,7.2vw,2.4rem)] font-medium leading-none tracking-[-0.035em] transition-colors duration-300 ${active ? "grad-orange" : "text-white group-hover:text-white"}`}>{n.label}</span>
                      </span>
                      <span className="flex items-center gap-3 text-white/40 transition-colors duration-300 group-hover:text-white/80">
                        <span className="hidden text-sm min-[360px]:inline">{MENU_NOTES[n.href]}</span>
                        <span className={`grid h-9 w-9 flex-none place-items-center rounded-full transition-all duration-500 ${active ? "bg-orange text-white" : "bg-white/[.06] group-hover:bg-white/15 group-hover:text-white"}`}>
                          <MenuArrow className="h-4 w-4 transition-transform duration-500 group-hover:rotate-45" />
                        </span>
                      </span>
                    </TLink>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="mt-auto pt-7">
            <div data-menu-item className="grid grid-cols-3 gap-2">
              {phone ? (
                <a href={telHref(phone)} tabIndex={open ? 0 : -1} className="menu-tile">
                  <PhoneIcon className="h-5 w-5" /><span>Call</span>
                </a>
              ) : null}
              {wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1} className="menu-tile">
                  <WhatsAppIcon className="h-5 w-5 text-[#25D366]" /><span>WhatsApp</span>
                </a>
              ) : null}
              {email ? (
                <a href={`mailto:${email}`} tabIndex={open ? 0 : -1} className="menu-tile">
                  <MailIcon className="h-5 w-5" /><span>Email</span>
                </a>
              ) : null}
            </div>
            <div data-menu-item className="mt-3">
              <Button href="/contact" variant="orange" arrow className="w-full !min-h-14 justify-center text-[1.05rem]">Start a project</Button>
            </div>
            {CLIENT_LOGIN ? (
              <div data-menu-item className="mt-3">
                <a href="/sign-in" tabIndex={open ? 0 : -1} className="flex min-h-12 w-full items-center justify-center rounded-full text-white/80 ring-1 ring-white/15 transition-colors hover:bg-white/10 hover:text-white">Client login</a>
              </div>
            ) : null}
            <p data-menu-item className="mt-5 flex items-center justify-between text-xs text-white/40">
              <span>{siteConfig.tagline}.</span>
              <span>Hyderabad, India</span>
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
