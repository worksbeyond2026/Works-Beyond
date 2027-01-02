"use client";

import { useState } from "react";
import { whatsappHref } from "@/config/site";
import { CheckIcon } from "@/components/ui/Icons";
import { packageGroups, rupees, type Feature, type Package, type PackageGroup } from "@/content/packages";

const text = (f: Feature) => (typeof f === "string" ? f : f.text);
const note = (f: Feature) => (typeof f === "string" ? null : f.note);

function GiftIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="8.5" width="17" height="4" rx="1" />
      <path d="M5 12.5v7.5h14v-7.5M12 8.5V20M12 8.5c-1.4-3.6-5.6-4-5.6-1.6 0 1.7 3 1.6 5.6 1.6Zm0 0c1.4-3.6 5.6-4 5.6-1.6 0 1.7-3 1.6-5.6 1.6Z" />
    </svg>
  );
}

function PackageCard({ p, group, shown, open, onToggle }: { p: Package; group: PackageGroup; shown: number; open: boolean; onToggle: () => void }) {
  const dark = !!p.bestSeller;
  const more = Math.max(0, p.features.length - shown);
  const wa = whatsappHref(`Hi Works Beyond, I'm interested in the ${p.name} ${group.label.toLowerCase()} package (${rupees(p.price)}${p.unit ? ` ${p.unit}` : ""}).`);
  return (
    <article className={`pk-card ${dark ? "is-best" : ""}`} aria-labelledby={`${p.id}-name`}>
      {dark ? <span aria-hidden className="pk-glow" /> : null}
      <div className="relative">
        <div className="flex min-h-7 items-center justify-between gap-3">
          <h3 id={`${p.id}-name`} className={`text-[.78rem] font-semibold uppercase tracking-[.2em] ${dark ? "text-orange-2" : "text-ember"}`}>{p.name}</h3>
          {dark ? <span className="pk-badge whitespace-nowrap">Best seller</span> : null}
        </div>
        <p className="mt-5 flex items-baseline gap-2">
          <span className={`text-[clamp(2.4rem,4vw,3.1rem)] font-semibold leading-none tracking-[-0.04em] ${dark ? "text-white" : "text-ink"}`}>{rupees(p.price)}</span>
          {p.unit ? <span className={`text-sm font-medium ${dark ? "text-mist" : "text-slate"}`}>{p.unit}</span> : null}
        </p>
        <p className={`mt-4 leading-snug lg:min-h-[2.6em] ${dark ? "text-white/75" : "text-slate"}`}>{p.pitch}</p>
      </div>

      <div className={`pk-list relative mt-8 border-t pt-6 ${dark ? "border-white/10" : "border-line"}`}>
        <p className={`text-[.72rem] font-semibold uppercase tracking-[.18em] ${dark ? "text-mist" : "text-slate"}`}>What you get</p>
        <ul id={`${p.id}-list`} className="mt-4 grid gap-2.5">
          {p.features.map((f, i) => (
            <li key={text(f)} hidden={!open && i >= shown} className={`flex gap-3 text-[.95rem] leading-snug ${dark ? "text-white/90" : "text-ink"}`}>
              <span className={`pk-tick ${dark ? "is-dark" : ""}`}><CheckIcon className="h-3 w-3" /></span>
              <span>{text(f)}</span>
            </li>
          ))}
        </ul>
        {more ? (
          <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`${p.id}-list`} className={`pk-more ${dark ? "is-dark" : ""}`}>
            {open ? "Show less" : `+${more} more included`}
            <svg viewBox="0 0 12 12" aria-hidden className={`h-3 w-3 transition-transform duration-300 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m3 4.5 3 3 3-3" /></svg>
          </button>
        ) : null}
      </div>

      <div className="pk-foot">
      {p.hint && p.complimentary.length ? (
        <div className="pk-hint mb-4">
          <p className="text-[.72rem] font-semibold uppercase tracking-[.18em] text-ember">Want more?</p>
          <p className="mt-2 text-[.93rem] leading-snug text-ink">{p.hint}</p>
        </div>
      ) : null}
      {p.complimentary.length ? (
        <div className={`pk-gift relative mb-6 ${dark ? "is-dark" : ""}`}>
          <p className="flex items-center gap-2 text-[.78rem] font-semibold uppercase tracking-[.18em]">
            <GiftIcon /> Complimentary
          </p>
          <ul className="mt-4 grid gap-3">
            {p.complimentary.map((f) => (
              <li key={text(f)} className="flex gap-3 text-[.93rem] leading-snug">
                <span aria-hidden className="pk-star">✦</span>
                <span>
                  {text(f)}
                  {note(f) ? <span className="mt-1 block text-[.78rem] opacity-70">{note(f)}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : p.hint ? (
        <div className="pk-hint mb-6">
          <p className="text-[.72rem] font-semibold uppercase tracking-[.18em] text-ember">Want more?</p>
          <p className="mt-2 text-[.93rem] leading-snug text-ink">{p.hint}</p>
        </div>
      ) : null}
        {wa ? (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={`btn w-full justify-center ${dark ? "btn-orange" : "btn-dark"}`}>
            <span>Get this package</span>
          </a>
        ) : null}
      </div>
    </article>
  );
}

/** Every card in a tab lists the same number of items, so cards line up with no empty space; the rest opens on request. */
const shownIn = (g: PackageGroup) => Math.min(...g.packages.map((p) => p.features.length));

const STEPS = [
  { t: "Design", b: "Layouts and visuals made for your business." },
  { t: "Development", b: "Built fast, secure and mobile ready." },
  { t: "Deployment", b: "Put live on your domain, with SSL." },
  { t: "Support", b: "1 year of hosting and help, free." },
];

export function PackageTabs() {
  const [active, setActive] = useState<PackageGroup["id"]>("website");
  const [open, setOpen] = useState<string[]>([]);
  const toggle = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  return (
    <div>
      <div className="pk-tabs-wrap">
        <div role="tablist" aria-label="Package type" className="pk-tabs">
          {packageGroups.map((g) => (
            <button
              key={g.id}
              role="tab"
              type="button"
              id={`tab-${g.id}`}
              aria-controls={`panel-${g.id}`}
              aria-selected={active === g.id}
              onClick={() => setActive(g.id)}
              className={`pk-tab ${active === g.id ? "is-on" : ""}`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {packageGroups.map((g) => (
        <section key={g.id} id={`panel-${g.id}`} role="tabpanel" aria-labelledby={`tab-${g.id}`} hidden={active !== g.id} className="pk-panel">
          <div className="wrap">
            <div className="mx-auto max-w-[46rem] text-center">
              <h2 className="t-2 grad">{g.title}</h2>
              <p className="lead mx-auto mt-4 text-slate">{g.intro}</p>
            </div>
          </div>

          <div className={`pk-grid wrap mt-6 md:mt-9 ${g.packages.length === 4 ? "is-4" : g.packages.length === 5 ? "is-5" : ""} ${g.packages.some((p) => open.includes(p.id)) ? "has-open" : ""}`}>
            {g.packages.map((p) => <PackageCard key={p.id} p={p} group={g} shown={shownIn(g)} open={open.includes(p.id)} onToggle={() => toggle(p.id)} />)}
          </div>
          <p className="wrap mt-3 text-center text-xs text-slate lg:hidden">Swipe to see every package</p>

          <div className="wrap mt-10 md:mt-14">
            <div className="pk-terms">
              {g.id === "website" ? (
                <div className="grid gap-4 border-b border-white/10 pb-8 sm:grid-cols-2 lg:grid-cols-4">
                  <p className="text-[.72rem] font-semibold uppercase tracking-[.2em] text-orange-2 sm:col-span-2 lg:col-span-4">We handle everything</p>
                  {STEPS.map((s, i) => (
                    <div key={s.t} className="flex gap-4">
                      <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-white/[.07] text-sm font-semibold text-orange-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/.08)]">{String(i + 1).padStart(2, "0")}</span>
                      <div>
                        <p className="font-semibold text-white">{s.t}</p>
                        <p className="mt-1 text-sm text-mist">{s.b}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className={g.id === "website" ? "pt-8" : ""}>
                <p className="text-[.72rem] font-semibold uppercase tracking-[.2em] text-orange-2">Good to know</p>
                <ul className="mt-4 grid gap-3 md:grid-cols-2 md:gap-x-10">
                  {g.terms.map((t) => (
                    <li key={t} className="flex gap-3 text-[.95rem] leading-relaxed text-white/80">
                      <span aria-hidden className="mt-[.55em] h-1.5 w-1.5 flex-none rounded-full bg-orange" />
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
