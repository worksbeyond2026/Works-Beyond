import { SplitReveal } from "@/components/motion/SplitReveal";
import { TLink } from "@/components/motion/PageTransition";
import { Tag } from "@/components/ui/Button";
import { Aurora } from "@/components/ui/Blocks";

type Crumb = { name: string; path: string };

/** Inner-page opening: a rounded light panel with the soft orange glow, breadcrumb, tag, gradient headline. */
export function PageHeader({
  crumbs,
  eyebrow,
  lines,
  intro,
  aside,
  size = "xl",
}: {
  crumbs: Crumb[];
  eyebrow?: string;
  lines: React.ReactNode[];
  intro?: React.ReactNode;
  aside?: React.ReactNode;
  size?: "xl" | "l";
}) {
  return (
    <section className="pt-3 md:pt-4">
      <div className="panel relative overflow-hidden pb-[clamp(1.75rem,3.6vw,3.25rem)] pt-[calc(var(--header-h)+clamp(1.5rem,3vw,2.5rem))]">
        <Aurora variant="side" />
        <div className="wrap relative">
          <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate md:mb-6">
            <ol className="flex flex-wrap items-center gap-2">
              <li><TLink href="/" className="link-u">Home</TLink></li>
              {crumbs.map((c, i) => (
                <li key={c.path} className="flex items-center gap-2">
                  <span aria-hidden>/</span>
                  {i === crumbs.length - 1 ? <span aria-current="page" className="font-medium text-ink">{c.name}</span> : <TLink href={c.path} className="link-u">{c.name}</TLink>}
                </li>
              ))}
            </ol>
          </nav>
          {eyebrow ? <Tag className="mb-4 md:mb-5">{eyebrow}</Tag> : null}
          <div className="grid gap-5 md:gap-8 lg:grid-cols-12 lg:items-end lg:gap-10">
            <div className="lg:col-span-8">
              <SplitReveal as="h1" trigger="load" className={`${size === "xl" ? "t-1" : "t-2"} grad`} lines={lines} />
            </div>
            {intro || aside ? (
              <div className="lg:col-span-4">
                {intro ? <div className="lead text-slate">{intro}</div> : null}
                {aside}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
