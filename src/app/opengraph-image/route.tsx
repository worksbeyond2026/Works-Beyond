import { readFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { MARK_DOTS, MARK_R, ORANGE_INDEX } from "@/components/brand/marks";

/**
 * Served at a fixed address (a plain route, not the opengraph-image file convention): the website's pages
 * live in the (site) route group, where Next.js would add an id to the image's address, and the pages and
 * structured data link to this exact address. Built once at build time.
 */
export const dynamic = "force-static";

/**
 * Social share card, built for the smallest place it appears: the WhatsApp thumbnail, a centred
 * square crop shrunk to about 110px. So the mark and the name fill that centre square and there
 * is no small text or hairline anywhere (they blur into smudges when shrunk). Wider previews
 * (LinkedIn, X, Slack) get the same bold lock-up with room around it.
 * The name is the brand kit's outlined wordmark, so no font loading.
 */
export function GET() {
  const word = readFileSync(path.join(process.cwd(), "public/brand/logo-wordmark-dark.svg"));
  const wordSrc = `data:image/svg+xml;base64,${word.toString("base64")}`;

  // Lock-up inside the centre 630×630 square: mark 300 wide, wordmark 540 wide, 46px apart.
  const markW = 300, k = markW / 467, markH = Math.round(444 * k);
  const wordW = 540, wordH = Math.round((wordW * 241) / 1342), gap = 46;
  const top = Math.round((630 - (markH + gap + wordH)) / 2);
  const markLeft = 600 - markW / 2;
  const [ox, oy] = MARK_DOTS[ORANGE_INDEX];
  const orbX = markLeft + (ox - 1) * k, orbY = top + (oy + 1) * k;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "linear-gradient(180deg, #17171a 0%, #0a0a0c 100%)" }}>
        {/* warm studio light from the orange dot */}
        <div style={{ position: "absolute", left: orbX - 460, top: orbY - 460, width: 920, height: 920, borderRadius: 9999, background: "radial-gradient(circle, rgba(242,82,29,0.38) 0%, rgba(242,82,29,0.12) 36%, rgba(242,82,29,0) 66%)" }} />
        <div style={{ position: "absolute", left: orbX - 70, top: orbY - 70, width: 140, height: 140, borderRadius: 9999, background: "radial-gradient(circle, rgba(255,110,50,0.75) 0%, rgba(242,82,29,0) 65%)" }} />
        <svg width={markW} height={markH} viewBox="1 -1 467 444" style={{ position: "absolute", left: markLeft, top }}>
          <defs>
            <radialGradient id="o" cx="0.35" cy="0.3" r="0.8">
              <stop offset="0" stopColor="#ffa070" />
              <stop offset="0.55" stopColor="#f2521d" />
              <stop offset="1" stopColor="#d23a0c" />
            </radialGradient>
          </defs>
          {MARK_DOTS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={MARK_R} fill={i === ORANGE_INDEX ? "url(#o)" : "#ffffff"} />
          ))}
        </svg>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wordSrc} width={wordW} height={wordH} alt="" style={{ position: "absolute", left: 600 - wordW / 2, top: top + markH + gap }} />
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
