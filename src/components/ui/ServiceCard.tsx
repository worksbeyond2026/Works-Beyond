/* eslint-disable @next/next/no-img-element -- pre-sized transparent WebP renders */
import { TLink } from "@/components/motion/PageTransition";
import { Arrow } from "@/components/ui/Button";
import { serviceVisual } from "@/content/showcase";
import type { Service } from "@/content/services";

/** White card: 3D render in a soft well, number, name, promise, arrow chip. */
export function ServiceCard({ s, i, headingLevel = 3, dark = false }: { s: Service; i: number; headingLevel?: 2 | 3; dark?: boolean; size?: "m" | "l" }) {
  const v = serviceVisual[s.slug];
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <TLink href={`/services/${s.slug}`} className={`group relative flex h-full flex-col p-3 transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-1.5 ${dark ? "card-dark" : "card"}`}>
      <div className={`relative grid aspect-[4/3] place-items-center overflow-hidden rounded-[1.15rem] ${dark ? "bg-[radial-gradient(80%_80%_at_50%_30%,#2b2b31,#111114)]" : "bg-[radial-gradient(80%_80%_at_50%_30%,#ffffff,#ececef)]"}`}>
        <span aria-hidden className="absolute bottom-[12%] left-1/2 h-[18%] w-[55%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgb(255_82_30/.35),transparent)] blur-xl transition-opacity duration-500 group-hover:opacity-100 md:opacity-60" />
        {v ? (
          <img src={v.image.small} width={v.image.w} height={v.image.h} alt="" loading="lazy" decoding="async" className="relative w-[72%] object-contain drop-shadow-[0_24px_24px_rgb(13_13_15/.2)] transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover:scale-[1.05]" />
        ) : null}
        <span className={`absolute left-4 top-4 text-sm font-medium ${dark ? "text-mist" : "text-slate"}`}>({String(i + 1).padStart(2, "0")})</span>
      </div>
      <div className="flex flex-1 items-start justify-between gap-5 px-3 pb-3 pt-5">
        <div>
          <H className="text-[1.35rem] font-semibold tracking-[-0.02em]">{s.name}</H>
          <p className={`mt-2 text-[0.98rem] leading-relaxed ${dark ? "text-mist" : "text-slate"}`}>{s.promise}</p>
        </div>
        <span className={`grid h-11 w-11 flex-none place-items-center rounded-full transition-all duration-500 group-hover:rotate-45 ${dark ? "bg-white text-ink" : "btn-dark"}`} aria-hidden>
          <Arrow className="h-3 w-3" />
        </span>
      </div>
    </TLink>
  );
}
