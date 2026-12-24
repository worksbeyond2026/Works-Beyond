import { PageHeader } from "./PageHeader";

/** Readable long-form layout for policy pages. */
export function LegalPage({ title, path, updated, children }: { title: string; path: string; updated: string; children: React.ReactNode }) {
  return (
    <>
      <PageHeader crumbs={[{ name: title, path }]} lines={[title]} intro={<>Last updated {updated}</>} />
      <section className="section">
        <div className="wrap">
          <div className="card prose-wb mx-auto !max-w-[56rem] p-7 text-[1.08rem] leading-[1.75] md:p-14">{children}</div>
        </div>
      </section>
    </>
  );
}
