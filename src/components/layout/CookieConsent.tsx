"use client";

import { MARK_DOTS, MARK_R, ORANGE_INDEX } from "@/components/brand/marks";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { TLink } from "@/components/motion/PageTransition";
import { ANALYTICS_CONFIGURED } from "@/lib/analytics";

/** Wait for the intro to finish before asking for consent. */
const introRemainingMs = () => Math.max(0, ((window as Window & { __wbIntroEnd?: number }).__wbIntroEnd ?? 0) - performance.now());

/**
 * Cookie & storage consent. The site itself sets no advertising or analytics
 * cookies today; this records the visitor's choice (in localStorage) so that
 * anything optional added later only runs if they allowed it.
 *
 * Read the choice anywhere with getConsent(); listen for "wb:consent" to react.
 * Reopen the panel by dispatching "wb:cookie-settings" (see CookieSettingsButton).
 */
export type Consent = { v: 1; analytics: boolean; marketing: boolean; at: string };
const KEY = "wb-consent";

export function getConsent(): Consent | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Consent) : null;
  } catch {
    return null;
  }
}

/** The brand mark (dot grid + orange dot), reimagined as a cookie with a bite out of it. */
/** The brand symbol (14 white dots + the orange one): dots pop in, then a soft
    shimmer ripples through the grid while the orange dot glows. */
function CookieMark() {
  return (
    <span className="relative grid h-11 w-11 flex-none place-items-center rounded-[.9rem] sm:h-16 sm:w-16 sm:rounded-[1.25rem] bg-[linear-gradient(180deg,#2a2a30,#121215)] shadow-[inset_0_1px_0_rgb(255_255_255/.08),0_16px_30px_-16px_#000]" aria-hidden>
      <svg viewBox="-2 -2 474 449" className="h-7 w-7 overflow-visible sm:h-10 sm:w-10">
        {MARK_DOTS.map(([x, y], i) => {
          const orange = i === ORANGE_INDEX;
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={MARK_R}
              fill={orange ? "#F26A24" : "#FFFFFF"}
              className={orange ? "cookie-dot cookie-orange" : "cookie-dot cookie-twinkle"}
              style={{ animationDelay: orange ? "900ms, 1.6s" : `${i * 55}ms, ${1.4 + ((x + y) / 900) * 1.6}s` }}
            />
          );
        })}
      </svg>
    </span>
  );
}

function Switch({ checked, onChange, disabled, label, id }: { checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean; label: string; id: string }) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative h-7 w-12 flex-none rounded-full transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff7a3d] disabled:cursor-not-allowed ${checked ? "bg-[linear-gradient(180deg,#ff6a33,#d93a0f)]" : "bg-white/15"} ${disabled ? "opacity-70" : ""}`}
    >
      <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/.35)] transition-transform duration-300 ease-[cubic-bezier(.16,1,.3,1)] ${checked ? "translate-x-5" : ""}`} />
    </button>
  );
}

export function CookieConsent() {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false); // drives the enter/exit transition
  const [custom, setCustom] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  const show = useCallback((customise = false) => {
    const c = getConsent();
    setAnalytics(c?.analytics ?? false);
    setMarketing(c?.marketing ?? false);
    setCustom(customise);
    setOpen(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
  }, []);

  useEffect(() => {
    const t = getConsent() ? 0 : window.setTimeout(() => show(), 1400 + introRemainingMs());
    const reopen = () => { show(true); setTimeout(() => panel.current?.querySelector<HTMLElement>("[role=switch]:not([disabled])")?.focus(), 450); };
    window.addEventListener("wb:cookie-settings", reopen);
    return () => { clearTimeout(t); window.removeEventListener("wb:cookie-settings", reopen); };
  }, [show]);

  const save = (a: boolean, m: boolean) => {
    const c: Consent = { v: 1, analytics: a, marketing: m, at: new Date().toISOString() };
    try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private mode: keep for this visit only */ }
    window.dispatchEvent(new CustomEvent("wb:consent", { detail: c }));
    setShown(false);
    setTimeout(() => setOpen(false), 450);
  };

  if (!open) return null;

  const rows = [
    { key: "essential", name: "Essential", desc: "Keeps the site working and remembers this choice. Always on.", checked: true, disabled: true },
    { key: "analytics", name: "Analytics", desc: ANALYTICS_CONFIGURED ? "Visit statistics with Google Analytics. Until you allow it, no analytics cookies are set and Google only receives basic cookieless signals. No names, emails or messages, ever." : "Anonymous visit statistics. We don’t run any today, so this stays off unless you allow it.", checked: analytics, set: setAnalytics },
    { key: "marketing", name: "Marketing", desc: "Measuring ad campaigns. Not in use today, and off unless you allow it.", checked: marketing, set: setMarketing },
  ];

  return (
    <div
      ref={panel}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className={`fixed inset-x-2.5 bottom-2.5 z-[80] sm:inset-x-auto sm:bottom-5 sm:left-5 sm:w-[24.5rem] transition-[opacity,transform] duration-500 ease-[cubic-bezier(.16,1,.3,1)] ${shown ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"}`}
    >
      <div className="card-dark relative overflow-hidden p-4 text-white shadow-[0_40px_80px_-30px_rgb(0_0_0/.75)] sm:p-6">
        <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.45),transparent)] blur-2xl" />
        <div className="relative flex items-center gap-3.5 sm:items-start sm:gap-5">
          <CookieMark />
          <div className="min-w-0">
            <p className="hidden text-xs font-semibold uppercase tracking-[.18em] text-[#ff8a57] sm:block">Cookies, honestly</p>
            <h2 id={titleId} className="text-[1.05rem] font-medium leading-[1.2] tracking-[-0.015em] sm:mt-2 sm:text-[1.25rem]">Just the essentials, unless you say otherwise.</h2>
          </div>
        </div>
        <p className="relative mt-3 text-[.88rem] leading-normal text-[#c9c9cf] sm:mt-4 sm:text-[.92rem]">
          We don’t use advertising cookies. Choose what else, if anything, you’re comfortable with. Read our{" "}
          <TLink href="/privacy" className="link-u font-semibold text-white">privacy policy</TLink>.
        </p>

        <div className={`relative grid transition-[grid-template-rows] duration-500 ease-[cubic-bezier(.16,1,.3,1)] ${custom ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
          <div className="overflow-hidden">
            <ul className="mt-5 grid gap-2">
              {rows.map((r) => (
                <li key={r.key} className="flex items-start justify-between gap-4 rounded-2xl bg-white/[.05] p-4 ring-1 ring-white/[.06]">
                  <label htmlFor={`ck-${r.key}`} className="min-w-0 cursor-pointer">
                    <span className="block font-semibold">{r.name}</span>
                    <span className="mt-1 block text-sm leading-snug text-[#a9a9b0]">{r.desc}</span>
                  </label>
                  <Switch id={`ck-${r.key}`} label={r.name} checked={r.checked} disabled={r.disabled} onChange={r.set} />
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="relative mt-4 flex flex-wrap items-center gap-2 sm:mt-5 sm:gap-2.5">
          {custom ? (
            <button type="button" onClick={() => save(analytics, marketing)} className="btn btn-orange !min-h-11 !px-4 text-[.9rem] sm:!px-5">Save my choices</button>
          ) : (
            <button type="button" onClick={() => save(true, true)} className="btn btn-orange !min-h-11 !px-4 text-[.9rem] sm:!px-5">Accept all</button>
          )}
          <button type="button" onClick={() => save(false, false)} className="btn btn-light !min-h-11 !px-4 text-[.9rem] sm:!px-5">Essentials only</button>
          <button type="button" onClick={() => setCustom((v) => !v)} aria-expanded={custom} className="ml-auto min-h-11 rounded-full px-2 py-2 text-[.9rem] font-semibold text-[#e4e4e8] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[#ff7a3d]">
            {custom ? "Hide options" : "Customise"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Footer link that reopens the consent panel. */
export function CookieSettingsButton({ className = "" }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event("wb:cookie-settings"))}>
      Cookie settings
    </button>
  );
}
