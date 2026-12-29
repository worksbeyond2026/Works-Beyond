/* eslint-disable @next/next/no-img-element -- small pre-sized WebP thumbnails */
import { serviceVisual } from "@/content/showcase";

/**
 * Small art-directed objects that sit inside section headlines, sized in em so
 * they scale with the type. Purely decorative (aria-hidden).
 */
const pill = "relative mx-[.14em] inline-block h-[.8em] translate-y-[.06em] rounded-full align-baseline";

/** Orange pill with the four process stages lighting up in turn. */
export function StepsPill() {
  return (
    <span aria-hidden className={`${pill} w-[1.75em] sm:w-[2.1em] [background:linear-gradient(180deg,#ff6a33_0%,#e8410f_55%,#c8340b_100%)] shadow-[inset_0_2px_0_rgb(255_255_255/.35),0_22px_44px_-14px_rgb(242_82_29/.7)]`}>
      <span className="absolute inset-x-[16%] top-1/2 h-[.035em] -translate-y-1/2 rounded-full bg-white/35" />
      <span className="step-run absolute inset-x-[16%] top-1/2 h-[.035em] -translate-y-1/2 origin-left rounded-full bg-white" />
      <span className="absolute inset-x-[12%] top-1/2 flex -translate-y-1/2 justify-between">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="step-dot block h-[.17em] w-[.17em] rounded-full bg-white shadow-[0_0_0_.04em_rgb(255_255_255/.28)]" style={{ animationDelay: `${i * 0.55}s` }} />
        ))}
      </span>
    </span>
  );
}

/** Light pill holding a row of overlapping service tiles, "all of it, one place". */
export function StackPill() {
  const slugs = ["branding", "websites", "mobile-apps", "video-editing", "ai-automation"];
  return (
    <span aria-hidden className={`${pill} w-[2.1em] sm:w-[2.5em] bg-white shadow-[inset_0_-2px_0_rgb(13_13_15/.06),0_22px_44px_-18px_rgb(13_13_15/.45)]`}>
      <span className="absolute inset-0 flex items-center justify-center">
        {slugs.map((slug, i) => {
          const v = serviceVisual[slug];
          if (!v) return null;
          return (
            <span key={slug} className={`float -ml-[.12em] first:ml-0 ${i === slugs.length - 1 ? "max-sm:hidden" : ""} grid h-[.6em] w-[.6em] place-items-center rounded-full bg-[#f1f1f3] ring-[.04em] ring-white`} style={{ ["--r" as string]: "0deg", animationDelay: `${-i * 1.1}s` }}>
              <img src={v.image.small} alt="" width={v.image.w} height={v.image.h} className="w-[78%] object-contain" />
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** Orange gradient emphasis for the key word of a headline. */
export function Accent({ children }: { children: React.ReactNode }) {
  return <span className="grad-orange">{children}</span>;
}
