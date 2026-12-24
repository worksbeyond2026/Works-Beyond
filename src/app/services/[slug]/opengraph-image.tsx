import { getService, services } from "@/content/services";
import { shareCard, shareSize } from "@/lib/share-card";

export const size = shareSize;
export const contentType = "image/png";
export const alt = "Works Beyond service";

export function generateStaticParams() {
  return services.map((s) => ({ slug: s.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = getService(slug);
  return shareCard({ eyebrow: "Hyderabad studio", title: s?.name ?? "Our services" });
}
