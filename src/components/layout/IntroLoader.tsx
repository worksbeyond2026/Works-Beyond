/**
 * Brand intro (every full page load): the fourteen dots of the Works Beyond mark fly in and lock into
 * the grid, the orange dot rises past them ("beyond"), lands with a pulse, the name slides up with
 * a glint, then the dark curtain closes onto the orange dot and the site is revealed.
 *
 * - Pure CSS on server-rendered HTML: no client bundle, nothing to hydrate.
 * - Every moving part animates ONLY transform and opacity, so the browser runs it on the GPU
 *   compositor. It stays smooth even while the main thread is busy hydrating the page
 *   (SVG-element transforms, clip-path and background-position would all stutter then).
 * - Shown when the inline script in <head> adds `html.wb-intro`: every full page load with JS on
 *   and no reduced-motion preference. Search engines and no-JS visitors never see it.
 * - Decorative: aria-hidden, and it never takes focus. The page underneath stays in the DOM.
 */
import type { CSSProperties } from "react";
import { MARK_DOTS, MARK_R, ORANGE_INDEX } from "@/components/brand/marks";

/** The mark is drawn 96px wide; its source space is the icon's 0–470 × −2–444 box. */
const K = 96 / 470;
const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const place = ([cx, cy]: readonly [number, number]) => ({ left: px((cx - MARK_R) * K), top: px((cy + 2 - MARK_R) * K) });

const DOTS = MARK_DOTS.filter((_, i) => i !== ORANGE_INDEX);
const ORB = MARK_DOTS[ORANGE_INDEX];
/** Where each dot flies in from (icon units), so the assembly feels like a gathering, not a fade. */
const FROM: [number, number][] = [
  [-420, -300], [-60, -520], [260, -460],
  [-560, -40], [-200, 380], [520, -260], [640, 60],
  [-640, 220], [-320, 520], [460, 520],
  [-480, 600], [40, 680], [300, 700], [700, 420],
];

export const INTRO_MS = 2100;

/**
 * Runs before first paint on every full page load (refresh or direct visit). In-site links are
 * client-side navigations, so they never replay it. Clears the class after the intro and tells
 * the page (wb:intro-end) so scroll animations can re-measure.
 */
export const introScript = `(function(){try{var d=document.documentElement;if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;d.classList.add("wb-intro");window.__wbIntroEnd=performance.now()+${INTRO_MS};setTimeout(function(){d.classList.remove("wb-intro");window.dispatchEvent(new Event("wb:intro-end"))},${INTRO_MS})}catch(e){}})();`;

const vars = (o: Record<string, string>) => o as CSSProperties;

export function IntroLoader() {
  const size = px(MARK_R * 2 * K);
  return (
    <div className="wbi" aria-hidden="true">
      <div className="wbi-iris" />
      <div className="wbi-aura" />
      <div className="wbi-stack">
        <div className="wbi-mark">
          {DOTS.map((d, i) => (
            <i
              key={i}
              className="wbi-dot"
              style={vars({ ...place(d), width: size, height: size, "--dx": px(FROM[i][0] * K), "--dy": px(FROM[i][1] * K), animationDelay: `${40 + i * 26}ms` })}
            />
          ))}
          <i className="wbi-ring" style={vars({ ...place(ORB), width: size, height: size })} />
          <i className="wbi-orb" style={vars({ ...place(ORB), width: size, height: size })} />
        </div>
        <div className="wbi-name">
          <span className="wbi-line"><span className="wbi-text">Works Beyond</span><span className="wbi-glint"><span className="wbi-text">Works Beyond</span></span></span>
          <span className="wbi-tag">From Idea to Impact</span>
        </div>
        <span className="wbi-bar"><i /></span>
      </div>
      <i className="wbi-pin" />
    </div>
  );
}
