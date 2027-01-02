/**
 * Central brand + business configuration.
 *
 * Every value that describes the real business lives here so nothing is
 * scattered or invented across components. Values that the owner has not
 * supplied yet are `null`; components hide anything that is `null` instead
 * of showing fake data. See README.md → "Business details to fill in".
 */

export const siteConfig = {
  name: "Works Beyond",
  legalName: "Works Beyond",
  tagline: "From Idea to Impact",
  description:
    "Works Beyond is a Hyderabad based creative and technology agency offering web development, custom software, branding, video editing, AI automation and digital marketing services worldwide.",
  /** Canonical origin. NEXT_PUBLIC_SITE_URL overrides it (e.g. for a staging host). */
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://www.worksbeyond.com").replace(/\/$/, ""),
  locale: "en_IN",
  language: "en-IN",
  /** Where the studio is based (city level only, no street address supplied). */
  base: { city: "Hyderabad", region: "Telangana", country: "IN" },
  areaServed: ["Hyderabad", "Telangana", "Andhra Pradesh", "India", "Worldwide"],

  /**
   * Contact details. Fill these with the real values; anything left null
   * is simply not rendered (no placeholder numbers or emails are shown).
   */
  contact: {
    email: (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "hello@worksbeyond.com") as string | null,
    /** Display format; tel: links strip the spaces (see telHref). */
    phone: (process.env.NEXT_PUBLIC_CONTACT_PHONE || "+91 90146 21810") as string | null,
    /** Digits only with country code, e.g. "919XXXXXXXXX" */
    whatsapp: (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "919014621810") as string | null,
  },

  /**
   * Public profiles (supplied by the owner 2026-12-24; X added 2026-12-25). null = not shown.
   * Each one appears in the footer, contact page and search data automatically.
   */
  social: {
    instagram: (process.env.NEXT_PUBLIC_INSTAGRAM_URL || "https://www.instagram.com/worksbeyond.official") as string | null,
    linkedin: (process.env.NEXT_PUBLIC_LINKEDIN_URL || "https://www.linkedin.com/company/worksbeyond/") as string | null,
    youtube: (process.env.NEXT_PUBLIC_YOUTUBE_URL || null) as string | null,
    x: (process.env.NEXT_PUBLIC_X_URL || "https://x.com/WorksBeyondHQ") as string | null,
  },

  /** Supplied by the owner 2026-12-25. */
  founder: { name: "Siva Goram", role: "Founder" },

  nav: [
    { href: "/work", label: "Work" },
    { href: "/services", label: "Services" },
    { href: "/packages", label: "Packages" },
    { href: "/process", label: "Process" },
    { href: "/about", label: "Studio" },
    { href: "/insights", label: "Insights" },
  ],
} as const;

export type SiteConfig = typeof siteConfig;

export function absoluteUrl(path = "/") {
  return `${siteConfig.url}${path.startsWith("/") ? path : `/${path}`}`;
}

export function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export function whatsappHref(text?: string) {
  const n = siteConfig.contact.whatsapp;
  if (!n) return null;
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export const socialLinks = (): [label: string, href: string][] => {
  const all: [string, string | null][] = [
    ["Instagram", siteConfig.social.instagram],
    ["LinkedIn", siteConfig.social.linkedin],
    ["YouTube", siteConfig.social.youtube],
    ["X", siteConfig.social.x],
  ];
  return all.filter((s): s is [string, string] => Boolean(s[1]));
};
