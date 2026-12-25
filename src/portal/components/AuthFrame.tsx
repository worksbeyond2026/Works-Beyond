import type { ReactNode } from "react";
import { Logo } from "./ui";

export function AuthFrame({ eyebrow, title, intro, children }: { eyebrow: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[28rem]">
        <div className="card-dark mb-4 flex items-center justify-center !rounded-full px-6 py-3.5">
          <Logo tone="dark" className="h-9 w-auto" />
        </div>
        <div className="card relative overflow-hidden p-7 sm:p-9">
          <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.2),transparent)] blur-2xl" />
          <p className="eyebrow relative">{eyebrow}</p>
          <h1 className="relative mt-2 text-[1.9rem] font-semibold leading-tight">{title}</h1>
          {intro ? <div className="relative mt-3 text-slate">{intro}</div> : null}
          <div className="relative mt-7">{children}</div>
        </div>
        <p className="mt-5 text-center text-xs text-slate">Works Beyond · From Idea to Impact</p>
      </div>
    </main>
  );
}
