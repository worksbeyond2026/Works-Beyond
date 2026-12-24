import { Rise } from "@/components/motion/SplitReveal";
import { StepIcon } from "@/components/ui/Icons";
import { processSteps } from "@/content/process";

/**
 * Home process: four stages strung on one glowing line, like dots on the
 * brand grid. The line carries a slow orange pulse from stage to stage.
 * Desktop: a horizontal run. Phones: the line runs down the left.
 */
export function ProcessFlow() {
  return (
    <Rise as="ol" className="pf relative mt-10 grid gap-4 md:mt-14 lg:grid-cols-4 lg:gap-5">
      {processSteps.map((s, i) => (
        <li key={s.title} className="pf-step group relative pl-12 lg:pl-0 lg:pt-16">
          {/* the line + node */}
          <span aria-hidden className="pf-rail" />
          <span aria-hidden className={`pf-node ${i === 0 ? "is-first" : ""}`} style={{ ["--d" as string]: `${i * 0.9}s` }}>
            <StepIcon i={i} className="h-4 w-4" />
          </span>

          <div className="glass relative h-full overflow-hidden p-6 transition-[transform,box-shadow] duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover:-translate-y-1.5 md:p-7">
            <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.45),transparent)] opacity-0 blur-2xl transition-opacity duration-700 group-hover:opacity-100" />
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-[.7rem] font-semibold uppercase tracking-[.2em] text-orange-2">Stage {String(i + 1).padStart(2, "0")}</p>
              <span aria-hidden className="grad-faint-dark text-[3.4rem] font-semibold leading-[.8] tracking-[-0.06em]">{String(i + 1).padStart(2, "0")}</span>
            </div>
            <h3 className="mt-5 text-[1.55rem] font-semibold leading-tight tracking-[-0.03em] text-white">{s.title}</h3>
            <p className="mt-2 font-medium text-white/80">{s.line}</p>
            <p className="mt-3 text-[.95rem] leading-relaxed text-mist">{s.body}</p>
            <ul className="mt-6 grid gap-2 border-t border-white/[.08] pt-5">
              {s.output.map((o) => (
                <li key={o} className="flex items-center gap-2.5 text-[.92rem] text-white/85">
                  <i aria-hidden className="h-1.5 w-1.5 flex-none rounded-full bg-orange shadow-[0_0_8px_#f2521d]" />
                  {o}
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </Rise>
  );
}
