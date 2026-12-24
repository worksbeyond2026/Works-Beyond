import { readFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { MARK_DOTS, MARK_R, ORANGE_INDEX } from "@/components/brand/marks";

export const shareSize = { width: 1200, height: 630 };

/**
 * Page-specific social preview (services, articles). Same studio look as the home card: black
 * ground, orange light, the mark. The page title sits in the centre 630px square because
 * WhatsApp and iMessage crop previews to a centred square; it is set large so it survives
 * being shrunk to a thumbnail.
 */
export function shareCard({ eyebrow, title: full }: { eyebrow: string; title: string }) {
  // Long headlines keep only their lead ("One studio or five vendors?") so the card stays bold.
  const title = full.length > 40 ? full.split(/(?<=[?:])\s/)[0] : full;
  const font = readFileSync(path.join(process.cwd(), "src/assets/fonts/urbanist-600.woff"));
  const size = title.length > 44 ? 56 : title.length > 34 ? 62 : title.length > 22 ? 70 : 82;
  const markW = 92, k = markW / 467, markH = Math.round(444 * k);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "linear-gradient(180deg, #17171a 0%, #0a0a0c 100%)", fontFamily: "Urbanist" }}>
        <div style={{ position: "absolute", left: 600 - 520, top: -300, width: 1040, height: 900, borderRadius: 9999, background: "radial-gradient(circle, rgba(242,82,29,0.30) 0%, rgba(242,82,29,0.08) 40%, rgba(242,82,29,0) 68%)" }} />
        <div style={{ position: "absolute", left: 285, top: 0, width: 630, height: 630, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 34px" }}>
          <svg width={markW} height={markH} viewBox="1 -1 467 444">
            {MARK_DOTS.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={MARK_R} fill={i === ORANGE_INDEX ? "#f2521d" : "#ffffff"} />
            ))}
          </svg>
          <div style={{ marginTop: 34, fontSize: 26, letterSpacing: 5, textTransform: "uppercase", color: "#ff7a3d" }}>{eyebrow}</div>
          <div style={{ marginTop: 18, fontSize: size, lineHeight: 1.04, letterSpacing: -2, color: "#ffffff", textAlign: "center", display: "flex", justifyContent: "center" }}>{title}</div>
          <div style={{ marginTop: 30, fontSize: 28, color: "#a3a3aa", letterSpacing: -0.5 }}>Works Beyond</div>
        </div>
      </div>
    ),
    { ...shareSize, fonts: [{ name: "Urbanist", data: font, weight: 600, style: "normal" }] },
  );
}
