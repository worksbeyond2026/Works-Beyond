import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { Logo } from "./ui";

const ADMIN_POINTS: { icon: IconName; title: string; body: string }[] = [
  { icon: "clients", title: "Every client in one place", body: "Contacts, projects, documents and secure links." },
  { icon: "invoices", title: "Billing that stays exact", body: "Quotations, invoices, receipts and renewals." },
  { icon: "care", title: "Care that runs itself", body: "Website checks, AMC terms and reminders." },
];

/**
 * The frame around sign in, recovery and single message pages. The admin screens get a split
 * layout with a brand panel; client facing pages keep one centred card.
 */
export function AuthFrame({ eyebrow, title, intro, children, variant = "card" }: { eyebrow: string; title: string; intro?: ReactNode; children: ReactNode; variant?: "card" | "admin" }) {
  const body = (
    <>
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="mt-2.5 text-[2rem] font-semibold leading-[1.1]">{title}</h1>
      {intro ? <div className="mt-3 text-[.97rem] leading-relaxed text-slate">{intro}</div> : null}
      <div className="mt-8">{children}</div>
    </>
  );

  if (variant === "admin") {
    return (
      <main id="main" className="grid min-h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <section aria-hidden className="card-dark !rounded-none relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-14 xl:p-16">
          <span className="grid-fade pointer-events-none absolute inset-0" />
          <span className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.35),transparent)] blur-3xl" />
          <span className="pointer-events-none absolute -bottom-40 -left-24 h-[24rem] w-[24rem] rounded-full bg-[radial-gradient(closest-side,rgb(255_122_61/.12),transparent)] blur-3xl" />
          <Logo tone="dark" className="relative h-11 w-auto self-start" />
          <div className="relative max-w-[30rem]">
            <p className="text-xs font-semibold uppercase tracking-[.2em] text-orange">Admin panel</p>
            <p className="mt-5 text-[clamp(2.2rem,3.4vw,3.1rem)] font-semibold leading-[1.05] tracking-[-0.035em]">
              The control room for <span className="bg-gradient-to-r from-[#ff8a57] to-orange bg-clip-text text-transparent">every client</span> we take beyond.
            </p>
            <ul className="mt-10 grid gap-5">
              {ADMIN_POINTS.map((p) => (
                <li key={p.title} className="flex items-start gap-4">
                  <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-white/[.06] text-orange ring-1 ring-white/10"><Icon name={p.icon} /></span>
                  <span><span className="block font-semibold">{p.title}</span><span className="mt-0.5 block text-sm text-mist">{p.body}</span></span>
                </li>
              ))}
            </ul>
          </div>
          <p className="relative flex items-center gap-2 text-sm text-mist"><Icon name="security" className="h-4 w-4 text-orange" />Protected by password and two factor sign in</p>
        </section>
        <section className="relative flex flex-col justify-center px-5 py-10 sm:px-10">
          <span aria-hidden className="pointer-events-none absolute right-0 top-0 h-72 w-72 bg-[radial-gradient(closest-side,rgb(242_82_29/.1),transparent)] blur-2xl" />
          <div className="relative mx-auto w-full max-w-[25rem] rise">
            <div className="card-dark mb-10 flex items-center justify-center !rounded-2xl px-6 py-4 lg:hidden"><Logo tone="dark" className="h-9 w-auto" /></div>
            {body}
          </div>
          <p className="relative mx-auto mt-12 w-full max-w-[25rem] text-xs text-slate">Works Beyond · From Idea to Impact</p>
        </section>
      </main>
    );
  }

  return (
    <main id="main" className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <span aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[30rem] w-[44rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.12),transparent)] blur-3xl" />
      <div className="relative w-full max-w-[29rem] rise">
        <div className="card-dark mb-4 flex items-center justify-center !rounded-2xl px-6 py-4">
          <Logo tone="dark" className="h-9 w-auto" />
        </div>
        <div className="card relative overflow-hidden p-7 sm:p-10">
          <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.16),transparent)] blur-2xl" />
          <div className="relative">{body}</div>
        </div>
        <p className="mt-6 text-center text-xs text-slate">Works Beyond · From Idea to Impact</p>
      </div>
    </main>
  );
}
