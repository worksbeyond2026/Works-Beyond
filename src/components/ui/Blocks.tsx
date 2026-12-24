import { Tag } from "@/components/ui/Button";
import { SplitReveal } from "@/components/motion/SplitReveal";

/** Soft blurred swoosh of orange, black and white light — pure CSS, no image. */
export function Aurora({ variant = "hero" }: { variant?: "hero" | "side" }) {
  if (variant === "side") {
    return (
      <div className="aurora" aria-hidden>
        <i className="drift" style={{ width: "95%", height: "70%", right: "-35%", top: "-12%", background: "radial-gradient(closest-side, #ff3d12 0%, #ff6a33 45%, rgb(255 120 70 / 0) 100%)", ["--b" as string]: "38px", ["--rot" as string]: "-18deg" }} />
        <i className="max-md:hidden" style={{ width: "120%", height: "16%", right: "-30%", top: "52%", background: "#0d0d0f", transform: "rotate(-32deg)", ["--b" as string]: "26px", opacity: 0.9 }} />
        <i className="max-md:hidden" style={{ width: "70%", height: "34%", right: "-6%", top: "40%", background: "#fff", transform: "rotate(-30deg)", ["--b" as string]: "40px" }} />
        <i style={{ width: "60%", height: "40%", left: "-20%", top: "-15%", background: "radial-gradient(closest-side, rgb(255 82 30 / .55), transparent)", ["--b" as string]: "50px" }} />
        {/* phones: a soft premium orange wash in place of the streaks */}
        <i className="md:hidden" style={{ width: "140%", height: "55%", left: "-40%", bottom: "-25%", background: "radial-gradient(closest-side, rgb(255 106 51 / .38), rgb(255 140 90 / .12) 60%, transparent)", ["--b" as string]: "40px" }} />
      </div>
    );
  }
  return (
    <div className="aurora" aria-hidden>
      <i className="drift" style={{ width: "62%", height: "60%", right: "-8%", top: "-22%", background: "radial-gradient(closest-side, #ff3a10 0%, #ff6a33 50%, rgb(255 120 70 / 0) 100%)", ["--b" as string]: "40px", ["--rot" as string]: "-20deg" }} />
      <i className="max-md:hidden" style={{ width: "58%", height: "13%", right: "-14%", top: "8%", background: "#0d0d0f", transform: "rotate(-28deg)", ["--b" as string]: "24px", opacity: 0.92 }} />
      <i className="max-md:hidden" style={{ width: "48%", height: "34%", right: "6%", top: "18%", background: "#fff", transform: "rotate(-28deg)", ["--b" as string]: "46px" }} />
      <i style={{ width: "40%", height: "50%", left: "-12%", bottom: "-30%", background: "radial-gradient(closest-side, rgb(255 90 40 / .35), transparent)", ["--b" as string]: "60px" }} />
      <i style={{ width: "70%", height: "70%", left: "10%", top: "20%", background: "radial-gradient(closest-side, rgb(255 255 255 / .9), transparent)", ["--b" as string]: "60px" }} />
      <i className="md:hidden" style={{ width: "150%", height: "45%", left: "-45%", bottom: "-18%", background: "radial-gradient(closest-side, rgb(255 106 51 / .34), rgb(255 140 90 / .1) 60%, transparent)", ["--b" as string]: "40px" }} />
    </div>
  );
}

/** Tag + gradient heading (+ optional intro), consistent across sections. */
export function SectionHead({
  tag,
  title,
  intro,
  id,
  align = "left",
  as = "h2",
  className = "",
  size = "t-2",
}: {
  tag: string;
  title: React.ReactNode[];
  intro?: React.ReactNode;
  id?: string;
  align?: "left" | "center";
  as?: "h1" | "h2";
  className?: string;
  size?: "t-1" | "t-2";
}) {
  const center = align === "center";
  return (
    <div className={`${center ? "mx-auto text-center" : ""} ${className}`}>
      <Tag>{tag}</Tag>
      <SplitReveal as={as} id={id} trigger={as === "h1" ? "load" : "scroll"} className={`${size} grad mt-6`} lines={title} />
      {intro ? <p className={`lead text-muted mt-6 ${center ? "mx-auto" : ""}`}>{intro}</p> : null}
    </div>
  );
}

/** Pill-style FAQ list built on <details>, so it works without JavaScript. */
/** Editorial accordion: numbered questions on hairlines; the open one turns orange and its answer glides open. */
export function FaqList({ items, className = "" }: { items: { q: string; a: string }[]; className?: string }) {
  return (
    <div className={`faq border-t border-line ${className}`}>
      {items.map((f, i) => (
        <details key={f.q} className="faq-item group relative border-b border-line" open={i === 0}>
          <summary className="grid cursor-pointer list-none grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 py-6 outline-none sm:grid-cols-[3rem_minmax(0,1fr)_auto] sm:gap-4 md:py-7 [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="faq-no text-sm font-semibold tabular-nums">{String(i + 1).padStart(2, "0")}</span>
            <span className="faq-q text-[clamp(1.15rem,1.8vw,1.6rem)] font-medium leading-snug tracking-[-0.025em]">{f.q}</span>
            <span aria-hidden className="faq-icon grid h-11 w-11 flex-none place-items-center rounded-full md:h-12 md:w-12">
              <svg viewBox="0 0 12 12" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M2 6h8M6 2v8" /></svg>
            </span>
          </summary>
          <p className="max-w-[62ch] pb-7 pl-[calc(2.25rem+.75rem)] pr-14 text-[1.03rem] leading-relaxed text-muted sm:pl-[4rem]">{f.a}</p>
          <span aria-hidden className="faq-rule" />
        </details>
      ))}
    </div>
  );
}

/** Browser-window frame around a website screenshot. */
export function BrowserFrame({ src, small, alt, url, priority = false, className = "", sizes = "(min-width: 1024px) 50vw, calc(100vw - 3rem)" }: { src: string; small?: string; alt: string; url: string; priority?: boolean; className?: string; sizes?: string }) {
  const host = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <div className={`overflow-hidden rounded-[1.1rem] bg-[#f1f1f3] shadow-[inset_0_0_0_1px_rgb(13_13_15/.06)] ${className}`}>
      <div className="flex items-center gap-3 px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden>
          <i className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
          <i className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
          <i className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="mx-auto min-w-0 truncate rounded-full bg-white px-3 py-1 sm:px-4 text-xs text-slate shadow-[0_1px_2px_rgb(13_13_15/.06)]">{host}</span>
        <span className="hidden w-[42px] flex-none sm:block" aria-hidden />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP screenshots */}
      <img
        src={small ?? src}
        srcSet={small ? `${small} 720w, ${src} 1440w` : undefined}
        sizes={sizes}
        width={1440}
        height={900}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        className="block aspect-[16/10] w-full object-cover object-top"
      />
    </div>
  );
}
