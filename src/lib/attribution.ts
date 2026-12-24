/**
 * First-touch lead attribution: where this visit came from (UTM tags or the referring site) and
 * the page it landed on. Kept in sessionStorage for the visit only, never sent to analytics, and
 * attached to an enquiry so the team email says which channel produced the lead.
 * Contains no personal data.
 */
export type Attribution = Partial<Record<"source" | "medium" | "campaign" | "term" | "content" | "referrer" | "landing", string>>;

const KEY = "wb-attribution";
const clip = (v: string | null | undefined) => (v ? v.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 120) : undefined);

export function captureAttribution() {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const q = new URLSearchParams(location.search);
    let referrer: string | undefined;
    try {
      const r = document.referrer ? new URL(document.referrer) : null;
      if (r && r.hostname !== location.hostname) referrer = r.hostname.replace(/^www\./, "");
    } catch {}
    const a: Attribution = {
      source: clip(q.get("utm_source")),
      medium: clip(q.get("utm_medium")),
      campaign: clip(q.get("utm_campaign")),
      term: clip(q.get("utm_term")),
      content: clip(q.get("utm_content")),
      referrer: clip(referrer),
      landing: clip(location.pathname),
    };
    sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(a).filter(([, v]) => v))));
  } catch {}
}

export function getAttribution(): Attribution | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Attribution) : undefined;
  } catch {
    return undefined;
  }
}

/** Human summary for the team email, e.g. "google / cpc · campaign: launch · landed on /services/websites". */
export function describeAttribution(a?: Attribution) {
  if (!a) return "Direct or unknown";
  const parts = [
    a.source || a.medium ? `${a.source || "?"} / ${a.medium || "?"}` : a.referrer ? `referral from ${a.referrer}` : "direct",
    a.campaign ? `campaign: ${a.campaign}` : "",
    a.term ? `term: ${a.term}` : "",
    a.content ? `content: ${a.content}` : "",
    a.landing ? `landed on ${a.landing}` : "",
  ];
  return parts.filter(Boolean).join(" · ");
}
