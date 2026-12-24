import { MARK_DOTS, MARK_R, ORANGE_INDEX } from "@/components/brand/marks";

/**
 * The brand symbol, alive: the fourteen grid dots breathe in a slow wave and
 * the orange dot drifts further out, then returns. Pure SVG + CSS.
 */
export function LivingMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="-60 -80 600 560" className={className} role="img" aria-label="The Works Beyond symbol: a grid of dots with one orange dot outside it">
      <defs>
        <radialGradient id="lm-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#f2521d" stopOpacity=".75" />
          <stop offset="1" stopColor="#f2521d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lm-orange" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff7a3d" />
          <stop offset="1" stopColor="#d93a0f" />
        </linearGradient>
      </defs>
      {MARK_DOTS.map(([x, y], i) =>
        i === ORANGE_INDEX ? (
          <g key={i} className="mk-orange">
            <circle cx={x} cy={y} r={MARK_R * 2.6} fill="url(#lm-glow)" />
            <circle cx={x} cy={y} r={MARK_R} fill="url(#lm-orange)" />
          </g>
        ) : (
          <circle key={i} className="mk-dot" cx={x} cy={y} r={MARK_R} fill="#fff" style={{ ["--d" as string]: `${((x + y) / 900) * 2.5}s` }} />
        ),
      )}
    </svg>
  );
}
