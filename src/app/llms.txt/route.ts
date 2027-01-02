import { absoluteUrl, siteConfig, socialLinks } from "@/config/site";
import { services } from "@/content/services";
import { projects } from "@/content/work";
import { articles } from "@/content/insights";

/**
 * /llms.txt: a plain markdown map of the site for AI assistants (llmstxt.org convention).
 * It is optional and not a ranking signal; it just gives answer engines an accurate, citable
 * summary. Built from the same content modules as the pages, so it never drifts from the site.
 */
// Built once at build time from the content files, like the pages it describes.
export const dynamic = "force-static";

export function GET() {
  const { email, phone, whatsapp } = siteConfig.contact;
  const lines = [
    `# ${siteConfig.name}`,
    "",
    `> ${siteConfig.description}`,
    "",
    `${siteConfig.name} ("${siteConfig.tagline}") is based in ${siteConfig.base.city}, ${siteConfig.base.region}, India, and works with businesses across Telangana, Andhra Pradesh, the rest of India and worldwide. Projects are delivered in any language the client's customers speak, for businesses in any industry. One team plans brand, web, apps, software, video, marketing and AI automation from the same brief, with one point of contact.`,
    "",
    "## Services",
    ...services.map((s) => `- [${s.name}](${absoluteUrl(`/services/${s.slug}`)}): ${s.promise}`),
    "",
    "## Work (client case studies, delivered end to end by the studio)",
    ...projects.map((p) => `- [${p.client}](${absoluteUrl(`/work/${p.slug}`)}): ${p.industry}. ${p.about} What we delivered: ${p.deliverables.join(", ")}. Live site: ${p.url}`),
    "",
    "## Insights",
    ...articles.map((a) => `- [${a.title}](${absoluteUrl(`/insights/${a.slug}`)}): ${a.description}`),
    "",
    "## Company",
    `- [About the studio](${absoluteUrl("/about")})`,
    `- [How projects run](${absoluteUrl("/process")})`,
    `- [Packages and pricing](${absoluteUrl("/packages")}): websites from ₹4,999, video editing from ₹699, Meta ads from ₹5,999 a month`,
    `- [Start a project](${absoluteUrl("/contact")})`,
    "",
    "## Contact",
    ...(email ? [`- Email: ${email}`] : []),
    ...(phone ? [`- Phone: ${phone}`] : []),
    ...(whatsapp ? [`- WhatsApp: https://wa.me/${whatsapp}`] : []),
    ...socialLinks().map(([label, href]) => `- ${label}: ${href}`),
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
