import { ImageResponse } from "next/og";
import { MARK_DOTS, ORANGE_INDEX } from "@/components/brand/marks";

export const alt = "Works Beyond — From idea to impact";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social preview: black card, orange glow, the symbol and the hero line. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "radial-gradient(70% 90% at 85% 20%, #3a1a0e 0%, #141416 55%, #0d0d0f 100%)", color: "#fff", padding: 80, justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 620 }}>
          <div style={{ fontSize: 34, color: "#FF7A3D" }}>Works Beyond</div>
          <div style={{ fontSize: 86, fontWeight: 600, lineHeight: 1.02, marginTop: 24, letterSpacing: -3 }}>Your brand, built to go beyond.</div>
          <div style={{ fontSize: 30, color: "#A3A3AA", marginTop: 32 }}>Creative &amp; technology studio, Hyderabad</div>
        </div>
        <svg width="380" height="360" viewBox="-2 -2 474 449">
          {MARK_DOTS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={41} fill={i === ORANGE_INDEX ? "#F2521D" : "#FFFFFF"} />
          ))}
        </svg>
      </div>
    ),
    size,
  );
}
