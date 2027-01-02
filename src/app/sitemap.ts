import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/config/site";
import { services } from "@/content/services";
import { projects } from "@/content/work";
import { articles } from "@/content/insights";

const UPDATED = new Date("2026-12-25");

export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number, lastModified = UPDATED) => ({ url: absoluteUrl(path), lastModified, priority });
  return [
    page("/", 1),
    page("/services", 0.9),
    ...services.map((s) => page(`/services/${s.slug}`, 0.9)),
    page("/packages", 0.9),
    page("/work", 0.8),
    ...projects.map((p) => page(`/work/${p.slug}`, 0.7)),
    page("/process", 0.6),
    page("/about", 0.7),
    page("/insights", 0.6),
    ...articles.map((a) => page(`/insights/${a.slug}`, 0.6, new Date(a.date))),
    page("/contact", 0.8),
    page("/privacy", 0.2),
    page("/terms", 0.2),
  ];
}
