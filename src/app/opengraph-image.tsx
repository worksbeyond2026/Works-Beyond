import { readFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Works Beyond. From idea to impact";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Social share card. Everything that matters (mark, name, tagline) sits in the centre 630×630
 * square, because WhatsApp, iMessage and others crop link previews to a centred square.
 * Uses the brand kit's outlined logo, so no font loading.
 */
export default function OpengraphImage() {
  const logo = readFileSync(path.join(process.cwd(), "public/brand/logo-stacked-dark.svg"));
  const src = `data:image/svg+xml;base64,${logo.toString("base64")}`;
  const H = 400, W = Math.round((H * 1200) / 940), left = 600 - W / 2, top = 315 - H / 2 - 8;
  // The orange dot inside the stacked logo (1200×940 space): (794.5, 105.8).
  const ox = left + (794.5 * W) / 1200, oy = top + (105.8 * H) / 940;
  const small = { fontSize: 19, letterSpacing: 3.5, textTransform: "uppercase" as const, color: "#8c8c94" };

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "linear-gradient(180deg, #161619 0%, #0b0b0d 100%)" }}>
        {/* warm studio light from the orange dot */}
        <div style={{ position: "absolute", left: ox - 420, top: oy - 420, width: 840, height: 840, borderRadius: 9999, background: "radial-gradient(circle, rgba(242,82,29,0.34) 0%, rgba(242,82,29,0.10) 38%, rgba(242,82,29,0) 68%)" }} />
        <div style={{ position: "absolute", left: ox - 34, top: oy - 34, width: 68, height: 68, borderRadius: 9999, background: "radial-gradient(circle, rgba(255,120,60,0.85) 0%, rgba(242,82,29,0) 70%)" }} />
        {/* thin frame */}
        <div style={{ position: "absolute", left: 28, top: 28, right: 28, bottom: 28, borderRadius: 28, border: "1.5px solid rgba(255,255,255,0.09)" }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={W} height={H} alt="" style={{ position: "absolute", left, top }} />
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 62, display: "flex", justifyContent: "center", alignItems: "center", ...small }}>
          <div style={{ width: 9, height: 9, borderRadius: 9999, background: "#f2521d", marginRight: 14 }} />
          <span style={{ color: "#c9c9cf" }}>worksbeyond.com</span>
        </div>
      </div>
    ),
    size,
  );
}
