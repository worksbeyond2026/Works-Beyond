import type { Metadata } from "next";
import { absoluteUrl, siteConfig } from "@/config/site";

type PageMeta = {
  title: string;
  description: string;
  path: string;
  image?: string;
  type?: "website" | "article";
  publishedTime?: string;
};

/**
 * The site-wide share card (app/opengraph-image/route.tsx). A page that sets its own `openGraph` object
 * replaces the inherited one, so the card is attached explicitly whenever a page has no image.
 */
export const DEFAULT_SHARE_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: `${siteConfig.name}. From Idea to Impact`, type: "image/png" };

/** Builds consistent, unique metadata for every route. */
export function pageMetadata({ title, description, path, image, type = "website", publishedTime }: PageMeta): Metadata {
  const url = absoluteUrl(path);
  const images = image ? [{ url: image, alt: title, ...(image.endsWith("/opengraph-image") ? { width: 1200, height: 630, type: "image/png" } : {}) }] : [DEFAULT_SHARE_IMAGE];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type,
      url,
      title: `${title} | ${siteConfig.name}`,
      description,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
      images,
      ...(publishedTime ? { publishedTime } : {}),
    },
    twitter: { card: "summary_large_image", title: `${title} | ${siteConfig.name}`, description, images: images.map((i) => i.url) },
  };
}

/**
 * Structured data: one connected entity graph. Every node has a stable @id so search engines and
 * answer engines can join them: the Organization offers each Service, each case study is a
 * CreativeWork made by the Organization, every page is part of the WebSite it publishes.
 * Only verified facts from siteConfig and the content modules are used (no ratings, no reviews,
 * no street address).
 */
export const orgId = `${siteConfig.url}/#organization`;
const websiteId = `${siteConfig.url}/#website`;
export const serviceId = (slug: string) => `${absoluteUrl(`/services/${slug}`)}#service`;
const LOGO = absoluteUrl("/android-chrome-512x512.png");

export function organizationSchema(offers: { slug: string; name: string; aka?: string[] }[] = []) {
  const sameAs = Object.values(siteConfig.social).filter(Boolean);
  const { email, phone } = siteConfig.contact;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["Organization", "ProfessionalService"],
        "@id": orgId,
        name: siteConfig.name,
        url: siteConfig.url,
        logo: { "@type": "ImageObject", "@id": `${siteConfig.url}/#logo`, url: LOGO, width: 512, height: 512, caption: siteConfig.name },
        image: { "@id": `${siteConfig.url}/#logo` },
        slogan: siteConfig.tagline,
        description: siteConfig.description,
        knowsLanguage: ["en", "te"],
        ...(offers.length ? { knowsAbout: [...new Set(offers.flatMap((o) => [o.name, ...(o.aka ?? [])]))] } : {}),
        address: {
          "@type": "PostalAddress",
          addressLocality: siteConfig.base.city,
          addressRegion: siteConfig.base.region,
          addressCountry: siteConfig.base.country,
        },
        areaServed: siteConfig.areaServed.map((name) =>
          name === "Worldwide" ? { "@type": "Place", name } : { "@type": name === "India" ? "Country" : name === "Hyderabad" ? "City" : "State", name },
        ),
        ...(email ? { email } : {}),
        ...(phone ? { telephone: phone } : {}),
        ...(email || phone
          ? { contactPoint: { "@type": "ContactPoint", contactType: "sales", availableLanguage: ["English", "Telugu"], areaServed: "IN", ...(email ? { email } : {}), ...(phone ? { telephone: phone } : {}) } }
          : {}),
        founder: { "@type": "Person", "@id": `${siteConfig.url}/about#founder`, name: siteConfig.founder.name, jobTitle: siteConfig.founder.role, url: `${siteConfig.url}/about`, worksFor: { "@id": orgId } },
        ...(sameAs.length ? { sameAs } : {}),
        ...(offers.length
          ? {
              hasOfferCatalog: {
                "@type": "OfferCatalog",
                name: `${siteConfig.name} services`,
                itemListElement: offers.map((o) => ({ "@type": "Offer", itemOffered: { "@id": serviceId(o.slug), "@type": "Service", name: o.name } })),
              },
            }
          : {}),
      },
      {
        "@type": "WebSite",
        "@id": websiteId,
        url: siteConfig.url,
        name: siteConfig.name,
        description: siteConfig.description,
        inLanguage: siteConfig.language,
        publisher: { "@id": orgId },
      },
    ],
  };
}

/** The page node: what kind of page it is, which site it belongs to, what it is about. */
export function webPageSchema(p: { type?: "WebPage" | "AboutPage" | "ContactPage" | "CollectionPage" | "FAQPage"; name: string; description: string; path: string; about?: string }) {
  const url = absoluteUrl(p.path);
  return {
    "@context": "https://schema.org",
    "@type": p.type ?? "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: p.name,
    description: p.description,
    inLanguage: siteConfig.language,
    isPartOf: { "@id": websiteId },
    about: { "@id": p.about ?? orgId },
    publisher: { "@id": orgId },
  };
}

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...items].map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: absoluteUrl(it.path),
    })),
  };
}

export function serviceSchema(s: { slug: string; name: string; description: string; capabilities: string[]; aka?: string[]; work?: { slug: string; client: string }[] }) {
  const url = absoluteUrl(`/services/${s.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": serviceId(s.slug),
    name: s.name,
    serviceType: s.name,
    ...(s.aka?.length ? { alternateName: s.aka } : {}),
    description: s.description,
    url,
    provider: { "@id": orgId },
    availableChannel: { "@type": "ServiceChannel", serviceUrl: absoluteUrl("/contact"), availableLanguage: ["English", "Telugu"] },
    areaServed: siteConfig.areaServed.map((name) => ({ "@type": "Place", name })),
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: s.name,
      itemListElement: s.capabilities.map((c) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: c } })),
    },
    ...(s.work?.length ? { subjectOf: s.work.map((w) => ({ "@id": `${absoluteUrl(`/work/${w.slug}`)}#work`, "@type": "CreativeWork", name: `${w.client} website` })) } : {}),
  };
}

/** A portfolio case study: a website the studio designed and developed for a named client. */
export function caseStudySchema(p: { slug: string; client: string; url: string; summary: string; about: string; industry: string; image: string; services: string[]; title: string; deliverables: string[] }) {
  const page = absoluteUrl(`/work/${p.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    "@id": `${page}#work`,
    name: `${p.client} case study`,
    headline: p.title,
    keywords: p.deliverables.join(", "),
    description: `${p.summary} ${p.about}`,
    url: page,
    image: absoluteUrl(p.image),
    genre: p.industry,
    creator: { "@id": orgId },
    publisher: { "@id": orgId },
    about: { "@type": "Organization", name: p.client, url: p.url },
    mainEntityOfPage: { "@id": `${page}#webpage` },
    isPartOf: { "@id": `${absoluteUrl("/work")}#webpage` },
    ...(p.services.length ? { mentions: p.services.map((sl) => ({ "@id": serviceId(sl) })) } : {}),
  };
}

/** An ordered list of the pages a collection page links to (/work, /services, /insights). */
export function itemListSchema(name: string, items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    itemListOrder: "https://schema.org/ItemListOrderAscending",
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, url: absoluteUrl(it.path) })),
  };
}

export function faqSchema(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

export function articleSchema(a: { title: string; description: string; path: string; date: string; service?: string }) {
  const url = absoluteUrl(a.path);
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${url}#article`,
    headline: a.title,
    description: a.description,
    datePublished: a.date,
    dateModified: a.date,
    url,
    image: absoluteUrl(`${a.path}/opengraph-image`),
    mainEntityOfPage: url,
    author: { "@type": "Organization", "@id": orgId, name: siteConfig.name, url: siteConfig.url },
    publisher: { "@id": orgId },
    isPartOf: { "@id": websiteId },
    ...(a.service ? { about: { "@id": serviceId(a.service) } } : {}),
    inLanguage: siteConfig.language,
  };
}
