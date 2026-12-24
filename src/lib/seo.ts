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

/** Builds consistent, unique metadata for every route. */
export function pageMetadata({ title, description, path, image, type = "website", publishedTime }: PageMeta): Metadata {
  const url = absoluteUrl(path);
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
      ...(image ? { images: [{ url: image }] } : {}),
      ...(publishedTime ? { publishedTime } : {}),
    },
    twitter: { card: "summary_large_image", title: `${title} | ${siteConfig.name}`, description },
  };
}

const orgId = `${siteConfig.url}/#organization`;

export function organizationSchema() {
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
        logo: absoluteUrl("/brand/logo-primary-light.svg"),
        image: absoluteUrl("/brand/social-navy-1080.png"),
        slogan: siteConfig.tagline,
        description: siteConfig.description,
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
        ...(sameAs.length ? { sameAs } : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${siteConfig.url}/#website`,
        url: siteConfig.url,
        name: siteConfig.name,
        inLanguage: siteConfig.language,
        publisher: { "@id": orgId },
      },
    ],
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

export function serviceSchema(s: { name: string; description: string; path: string; capabilities: string[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: s.name,
    serviceType: s.name,
    description: s.description,
    url: absoluteUrl(s.path),
    provider: { "@id": orgId },
    areaServed: siteConfig.areaServed.map((name) => ({ "@type": "Place", name })),
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: s.name,
      itemListElement: s.capabilities.map((c) => ({ "@type": "Offer", itemOffered: { "@type": "Service", name: c } })),
    },
  };
}

export function faqSchema(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

export function articleSchema(a: { title: string; description: string; path: string; date: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title,
    description: a.description,
    datePublished: a.date,
    dateModified: a.date,
    mainEntityOfPage: absoluteUrl(a.path),
    author: { "@id": orgId, "@type": "Organization", name: siteConfig.name },
    publisher: { "@id": orgId, "@type": "Organization", name: siteConfig.name, logo: { "@type": "ImageObject", url: absoluteUrl("/brand/logo-primary-light.svg") } },
    inLanguage: siteConfig.language,
  };
}
