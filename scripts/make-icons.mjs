/**
 * Generates the site icons (favicon.svg, favicon.ico, apple-touch-icon, android-chrome-*) from the
 * brand mark in the v3 look: ink-black tile, soft orange glow, white grid, glowing orange dot.
 * Run once after a brand change: `node scripts/make-icons.mjs` (uses sharp, already installed with Next).
 */
import sharp from "sharp";
import { writeFileSync } from "node:fs";

const DOTS = [
  [117, 103], [223, 103], [328, 103],
  [117, 202], [223, 202], [326, 202], [427, 202],
  [42, 302], [139, 302], [326, 302],
  [117, 402], [223, 402], [326, 402], [427, 402],
];
const ORB = [424, 40];
const R = 41;
// Mark bounds: x 1..468, y -1..443, centre (234.5, 221).

/** @param {{ rounded: boolean, scale: number, tiny?: boolean }} o  scale = mark width / tile width */
function svg({ rounded, scale, tiny = false }) {
  const S = 600, k = (S * scale) / 467, tx = S / 2 - 234.5 * k, ty = S / 2 - 221 * k;
  const rx = rounded ? 132 : 0;
  const dots = DOTS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${R}" fill="url(#w)"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" role="img" aria-label="Works Beyond"><title>Works Beyond</title>
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d1d22"/><stop offset="1" stop-color="#0a0a0c"/></linearGradient>
<radialGradient id="glow" cx="${(tx + ORB[0] * k) / S}" cy="${(ty + ORB[1] * k) / S}" r=".75"><stop offset="0" stop-color="#f2521d" stop-opacity="${tiny ? 0 : 0.42}"/><stop offset=".45" stop-color="#f2521d" stop-opacity="${tiny ? 0 : 0.1}"/><stop offset="1" stop-color="#f2521d" stop-opacity="0"/></radialGradient>
<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dcdce2"/></linearGradient>
<radialGradient id="o" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffa070"/><stop offset=".55" stop-color="#f2521d"/><stop offset="1" stop-color="#d23a0c"/></radialGradient>
<filter id="h" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="22"/></filter>
<clipPath id="c"><rect width="${S}" height="${S}" rx="${rx}"/></clipPath>
</defs>
<g clip-path="url(#c)">
<rect width="${S}" height="${S}" fill="url(#bg)"/>
<rect width="${S}" height="${S}" fill="url(#glow)"/>
${rounded ? `<rect x="1.5" y="1.5" width="${S - 3}" height="${S - 3}" rx="${rx - 1.5}" fill="none" stroke="#ffffff" stroke-opacity=".09" stroke-width="3"/>` : ""}
<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(4)})">
${dots}
${tiny ? "" : `<circle cx="${ORB[0]}" cy="${ORB[1]}" r="${R * 1.25}" fill="#f2521d" opacity=".75" filter="url(#h)"/>`}
<circle cx="${ORB[0]}" cy="${ORB[1]}" r="${R}" fill="url(#o)"/>
</g></g></svg>`;
}

const png = (s, size) => sharp(Buffer.from(s), { density: 72 * (size / 600) * 4 }).resize(size, size).png().toBuffer();

// Browser tab: rounded tile; at 16-48px the glow just muddies, so the ICO uses a crisper variant.
const tab = svg({ rounded: true, scale: 0.64 });
const tabTiny = svg({ rounded: true, scale: 0.7, tiny: true });
writeFileSync("public/favicon.svg", tab);
// iOS rounds the corners itself: full-bleed square.
writeFileSync("public/apple-touch-icon.png", await png(svg({ rounded: false, scale: 0.6 }), 180));
// Android may mask to a circle: keep the mark inside the safe zone.
for (const n of [192, 512]) writeFileSync(`public/android-chrome-${n}x${n}.png`, await png(svg({ rounded: false, scale: 0.56 }), n));

// favicon.ico with PNG entries (16, 32, 48).
const sizes = [16, 32, 48];
const imgs = await Promise.all(sizes.map((n) => png(tabTiny, n)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let off = head.length;
sizes.forEach((n, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(n, e); head.writeUInt8(n, e + 1); head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
  head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(imgs[i].length, e + 8); head.writeUInt32LE(off, e + 12);
  off += imgs[i].length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([head, ...imgs]));
console.log("icons written");
