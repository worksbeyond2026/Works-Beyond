/** Shared with the browser: no server imports. */

/** Bundled OFL handwriting fonts (public/portal-assets/fonts/signature). `scale` evens out their very different sizes. */
export const typedStyles = [
  { key: "delafield", label: "Classic", family: "Sig Mrs Saint Delafield", file: "mrs-saint-delafield-latin-400-normal.woff2", scale: 1.15 },
  { key: "allison", label: "Flowing", family: "Sig Allison", file: "allison-latin-400-normal.woff2", scale: 1.05 },
  { key: "muellerhoff", label: "Formal", family: "Sig Herr Von Muellerhoff", file: "herr-von-muellerhoff-latin-400-normal.woff2", scale: 1.1 },
  { key: "nautigal", label: "Elegant", family: "Sig The Nautigal", file: "the-nautigal-latin-400-normal.woff2", scale: 1.25 },
] as const;
export type TypedStyleKey = (typeof typedStyles)[number]["key"];
export const typedStyle = (key: string) => typedStyles.find((s) => s.key === key);

/**
 * Characters every bundled font draws. Anything else would fall back to another font and change
 * how the signature looks, so those names are asked to draw or upload instead.
 */
export const TYPED_NAME = /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ .'-]{1,79}$/;

export const CONSENT_VERSION = "2026-12-v1";
export const consentText = (documentLabel: string) =>
  `I agree to sign this ${documentLabel} electronically. I confirm that I have reviewed the complete document, that the signature I have chosen is mine, and that I am authorised to sign it. I understand that my name, signature, email verification, the date and time and this exact document version are recorded. This is an electronic signature, not a certificate based digital signature or Aadhaar eSign.`;

/** Drawn signatures travel as normalised strokes: x, y in a 1000 by 300 box, pressure 0 to 1. */
export const DRAW_BOX = { w: 1000, h: 300 } as const;
export type Stroke = { x: number; y: number; p: number; t: number }[];
export const STROKE_LIMITS = { strokes: 120, points: 6000 } as const;

/** Upload limits for the cleaned PNG the browser sends (it trims, removes white and re-encodes). */
export const UPLOAD_LIMITS = { rawBytes: 5 * 1024 * 1024, pngBytes: 700 * 1024, minW: 160, minH: 50, maxW: 2400, maxH: 1200 } as const;

/**
 * Builds a vector rendering of drawn strokes as SVG path elements. Width follows pressure when the
 * device reports it, otherwise speed, like ink. Used for the on screen preview and the PDF.
 */
export function strokesToSvg(strokes: Stroke[], color = "#14143c") {
  const parts: string[] = [];
  for (const s of strokes) {
    if (s.length === 1) {
      const p = s[0]!;
      parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(3 + p.p * 3).toFixed(2)}" fill="${color}"/>`);
      continue;
    }
    const hasPressure = s.some((p) => Math.abs(p.p - 0.5) > 0.01);
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1]!;
      const b = s[i]!;
      const prev = s[i - 2] ?? a;
      const next = s[i + 1] ?? b;
      let w: number;
      if (hasPressure) w = 3 + b.p * 6;
      else {
        const dt = Math.max(1, b.t - a.t);
        const v = Math.hypot(b.x - a.x, b.y - a.y) / dt; // box units per ms
        w = Math.max(3, Math.min(8, 8 / (v * 0.5 + 1)));
      }
      // Catmull-Rom to cubic Bezier for a smooth line through the points.
      const c1x = a.x + (b.x - prev.x) / 6, c1y = a.y + (b.y - prev.y) / 6;
      const c2x = b.x - (next.x - a.x) / 6, c2y = b.y - (next.y - a.y) / 6;
      parts.push(`<path d="M${a.x.toFixed(1)} ${a.y.toFixed(1)}C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}" stroke-width="${w.toFixed(2)}"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DRAW_BOX.w} ${DRAW_BOX.h}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">${parts.join("")}</svg>`;
}

/** Checks and rounds strokes from the browser. Throws a readable message. */
export function normaliseStrokes(raw: unknown): Stroke[] {
  if (!Array.isArray(raw) || !raw.length) throw new Error("Draw your signature first.");
  if (raw.length > STROKE_LIMITS.strokes) throw new Error("That signature has too many strokes. Clear it and try again.");
  let total = 0;
  let inkLength = 0;
  const out: Stroke[] = [];
  for (const s of raw) {
    if (!Array.isArray(s) || !s.length) continue;
    const stroke: Stroke = [];
    for (const p of s) {
      const x = Number(p?.x), y = Number(p?.y), pr = Number(p?.p ?? 0.5), t = Number(p?.t ?? 0);
      if (![x, y, pr, t].every(Number.isFinite)) throw new Error("That drawing could not be read. Clear it and try again.");
      if (x < -5 || x > DRAW_BOX.w + 5 || y < -5 || y > DRAW_BOX.h + 5 || pr < 0 || pr > 1 || t < 0) throw new Error("That drawing could not be read. Clear it and try again.");
      const last = stroke[stroke.length - 1];
      if (last) inkLength += Math.hypot(x - last.x, y - last.y);
      stroke.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, p: Math.round(pr * 100) / 100, t: Math.round(t) });
      if (++total > STROKE_LIMITS.points) throw new Error("That signature is too detailed. Clear it and draw it again.");
    }
    if (stroke.length) out.push(stroke);
  }
  if (!out.length || inkLength < 120) throw new Error("That looks too small to be a signature. Please draw it again.");
  return out;
}

export const requestStatusLabel: Record<string, string> = { PENDING: "Waiting", COMPLETED: "Signed", DECLINED: "Declined", CANCELLED: "Cancelled" };
/** Maps request statuses onto the shared badge colours. */
export const requestStatusTone = (s: string) => (s === "COMPLETED" ? "ACCEPTED" : s === "PENDING" ? "SENT" : s === "DECLINED" ? "REJECTED" : "ARCHIVED");
export const methodLabel = { TYPED: "Typed", DRAWN: "Drawn", UPLOADED: "Uploaded image" } as const;
