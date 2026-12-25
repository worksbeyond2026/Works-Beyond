import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { articles, getArticle, type Block } from "@/content/insights";
import { getService } from "@/content/services";
import { pageMetadata, breadcrumbSchema, articleSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHeader } from "@/components/layout/PageHeader";
import { TLink } from "@/components/motion/PageTransition";
import { Button } from "@/components/ui/Button";

/** Fully prerendered from generateStaticParams; the page reads `params`, so navigation waits for it. */
export const instant = false;

export function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) return {};
  return pageMetadata({ title: a.seoTitle ?? a.title, description: a.description, path: `/insights/${a.slug}`, image: `/insights/${a.slug}/opengraph-image`, type: "article", publishedTime: a.date });
}

function Render({ b }: { b: Block }) {
  switch (b.type) {
    case "h2": return <h2>{b.text}</h2>;
    case "list": return <ul>{b.items.map((i) => <li key={i}>{i}</li>)}</ul>;
    case "quote": return <blockquote>{b.text}</blockquote>;
    default: return <p>{b.text}</p>;
  }
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) notFound();
  const path = `/insights/${a.slug}`;
  const service = getService(a.service);
  const more = articles.filter((x) => x.slug !== a.slug).slice(0, 2);
  const date = new Date(a.date).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Insights", path: "/insights" }, { name: a.title, path }])} />
      <JsonLd data={articleSchema({ title: a.title, description: a.description, path, date: a.date, service: a.service })} />
      <PageHeader
        crumbs={[{ name: "Insights", path: "/insights" }, { name: a.topic, path }]}
        eyebrow={a.topic}
        size="l"
        lines={[a.title]}
        intro={<><span>By the Works Beyond team</span><span className="mx-3 inline-block h-1 w-1 rounded-full bg-current align-middle opacity-60" /><time dateTime={a.date}>{date}</time><span className="mx-3 inline-block h-1 w-1 rounded-full bg-current align-middle opacity-60" />{a.readMinutes} min read</>}
      />
      <article className="section">
        <div className="wrap grid gap-16 lg:grid-cols-12">
          <div className="card prose-wb !max-w-none p-7 text-[1.12rem] leading-[1.75] md:p-12 lg:col-span-8">
            <p className="lead !max-w-none font-medium">{a.description}</p>
            {a.body.map((b, i) => <Render key={i} b={b} />)}
          </div>
          {service ? (
            <aside className="lg:col-span-4">
              <div className="card-dark sticky top-28 p-8">
                <p className="text-sm text-mist">Related service</p>
                <p className="t-3 mt-2">{service.name}</p>
                <p className="mt-3 text-mist">{service.promise}</p>
                <div className="mt-6"><Button href={`/services/${service.slug}`} variant="light" arrow>Explore {service.short}</Button></div>
              </div>
            </aside>
          ) : null}
        </div>
      </article>
      <section className="panel section">
        <div className="wrap">
          <h2 className="mb-8"><span className="tag">Keep reading</span></h2>
          <ul className="grid gap-8 md:grid-cols-2">
            {more.map((m) => (
              <li key={m.slug}>
                <TLink href={`/insights/${m.slug}`} className="card group block h-full p-8">
                  <span className="block text-[1.4rem] font-semibold leading-tight tracking-[-0.02em]">{m.title}</span>
                  <span className="mt-3 block text-slate">{m.description}</span>
                </TLink>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
