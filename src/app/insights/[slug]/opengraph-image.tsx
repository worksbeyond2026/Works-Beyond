import { articles } from "@/content/insights";
import { shareCard, shareSize } from "@/lib/share-card";

export const size = shareSize;
export const contentType = "image/png";
export const alt = "Works Beyond insight";

export function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = articles.find((x) => x.slug === slug);
  return shareCard({ eyebrow: a?.topic ?? "Insights", title: a?.title ?? "Insights" });
}
