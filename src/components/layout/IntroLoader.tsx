/**
 * Brand intro (every full page load): the fourteen dots of the Works Beyond mark fly in and lock into
 * the grid, the orange dot rises past them ("beyond"), lands with a pulse, the name slides up,
 * then the dark curtain irises shut onto the orange dot and the site is revealed.
 *
 * - Pure CSS animation on server-rendered SVG: no client bundle, nothing to hydrate.
 * - Shown when the inline script in <head> adds `html.wb-intro`: every full page load with JS on
 *   and no reduced-motion preference. Search engines and no-JS visitors never see it.
 * - Decorative: aria-hidden, and it never takes focus. The page underneath stays in the DOM.
 */
import { MARK_DOTS, MARK_R, ORANGE_INDEX } from "@/components/brand/marks";

const DOTS = MARK_DOTS.filter((_, i) => i !== ORANGE_INDEX);
const [OX, OY] = MARK_DOTS[ORANGE_INDEX];
/** Where each dot flies in from (viewBox units), so the assembly feels like a gathering, not a fade. */
const FROM: [number, number][] = [
  [-420, -300], [-60, -520], [260, -460],
  [-560, -40], [-200, 380], [520, -260], [640, 60],
  [-640, 220], [-320, 520], [460, 520],
  [-480, 600], [40, 680], [300, 700], [700, 420],
];

export const INTRO_MS = 2900;

/**
 * Runs before first paint on every full page load (refresh or direct visit). In-site links are
 * client-side navigations, so they never replay it. Clears the class after the intro.
 */
export const introScript = `(function(){try{var d=document.documentElement;if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;d.classList.add("wb-intro");window.__wbIntroEnd=performance.now()+${INTRO_MS};setTimeout(function(){d.classList.add("wb-intro-done");setTimeout(function(){d.classList.remove("wb-intro","wb-intro-done")},300)},${INTRO_MS})}catch(e){}})();`;

export function IntroLoader() {
  return (
    <div className="wbi" aria-hidden="true">
      <div className="wbi-aura" />
      <div className="wbi-stack">
        <svg className="wbi-mark" viewBox="0 -2 470 446" width="96" height="91" overflow="visible">
          {DOTS.map(([cx, cy], i) => (
            <circle
              key={i}
              className="wbi-dot"
              cx={cx}
              cy={cy}
              r={MARK_R}
              style={{ ["--dx" as string]: `${FROM[i][0]}px`, ["--dy" as string]: `${FROM[i][1]}px`, animationDelay: `${80 + i * 38}ms` }}
            />
          ))}
          <circle className="wbi-ring" cx={OX} cy={OY} r={MARK_R} />
          <circle className="wbi-orb" cx={OX} cy={OY} r={MARK_R} />
        </svg>
        <div className="wbi-name">
          <span className="wbi-line"><span>Works Beyond</span></span>
          <span className="wbi-tag">From idea to impact</span>
        </div>
        <span className="wbi-bar"><i /></span>
      </div>
    </div>
  );
}
