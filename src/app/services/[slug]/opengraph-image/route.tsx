import { getService, services } from "@/content/services";
import { shareCard } from "@/lib/share-card";

/**
 * Served at a fixed address (a plain route, not the opengraph-image file convention): the website's pages
 * live in the (site) route group, where Next.js would add an id to the image's address, and the pages and
 * structured data link to this exact address. Built once at build time.
 */
export const dynamic = "force-static";

export function generateStaticParams() {
  return services.map((s) => ({ slug: s.slug }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = getService(slug);
  return shareCard({ eyebrow: "Hyderabad studio", title: s?.name ?? "Our services" });
}
