import { MARK_DOTS, MARK_R, ORANGE_INDEX } from "./marks";

type Props = {
  className?: string;
  /** colour of the 14 grid dots */
  tone?: "ink" | "white";
  title?: string;
};

/** The symbol as inline SVG with addressable dots (data-dot) for animation. */
export function LogoMark({ className, tone = "white", title }: Props) {
  const fill = tone === "white" ? "#FFFFFF" : "#00043C";
  return (
    <svg
      viewBox="-2 -2 474 449"
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      {MARK_DOTS.map(([x, y], i) => (
        <circle
          key={i}
          data-dot={i}
          cx={x}
          cy={y}
          r={MARK_R}
          fill={i === ORANGE_INDEX ? "#F26A24" : fill}
          style={{ transformBox: "fill-box", transformOrigin: "center" }}
        />
      ))}
    </svg>
  );
}
