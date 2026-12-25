import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getService } from "@/portal/server/catalogue/service";
import { AppError } from "@/portal/server/errors";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { PageHead } from "@/portal/components/ui";
import { savePackageAction, updateServiceAction } from "../actions";
import { PackageForm, ServiceForm } from "./ServiceForms";

export const metadata: Metadata = { title: "Service" };

const billing = { ONE_TIME: "One time", MONTHLY: "Monthly", HOURLY: "Hourly" } as const;

export default async function ServicePage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  let s;
  try {
    s = await getService(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/services" className="hover:text-ink">Services</Link> <span aria-hidden>/</span> {s.name}</nav>
      <PageHead eyebrow="Service" title={s.name} intro={`Slug "${s.slug}" matches the public website page.`} />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <section className="grid content-start gap-4" aria-labelledby="pk-h">
          <h2 id="pk-h" className="text-xl font-semibold">Packages</h2>
          {s.packages.length ? s.packages.map((p) => (
            <details key={p.id} className={`card group p-6 ${p.active ? "" : "opacity-70"}`}>
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
                <span>
                  <span className="block text-lg font-semibold">{p.name}{!p.active ? <span className="ml-2 text-xs font-bold uppercase tracking-wider text-slate">Hidden</span> : null}</span>
                  <span className="text-sm text-slate">{billing[p.billingType]}{p.timelineDays ? ` · about ${p.timelineDays} working days` : ""}{p.inclusions.length ? ` · ${p.inclusions.length} inclusions` : ""}</span>
                </span>
                <span className="text-xl font-semibold tabular-nums">{formatMoney(p.priceMinor, p.currency) ?? <span className="text-base font-medium text-slate">Price on request</span>}</span>
              </summary>
              <div className="mt-6 border-t border-line pt-6">
                <PackageForm action={savePackageAction.bind(null, s.id, p.id)} values={{ name: p.name, description: p.description ?? "", price: moneyInput(p.priceMinor), billingType: p.billingType, inclusions: p.inclusions.join("\n"), timelineDays: p.timelineDays ? String(p.timelineDays) : "", active: p.active }} submitLabel="Save package" />
              </div>
            </details>
          )) : <p className="card p-6 text-slate">No packages yet. Add your first one below with the price you charge.</p>}
          <section className="card p-6" aria-labelledby="new-h">
            <h3 id="new-h" className="text-lg font-semibold">Add a package</h3>
            <div className="mt-5"><PackageForm action={savePackageAction.bind(null, s.id, null)} submitLabel="Add package" resetOnSuccess /></div>
          </section>
        </section>
        <aside className="card content-start p-6">
          <h2 className="text-lg font-semibold">Service details</h2>
          <div className="mt-5"><ServiceForm action={updateServiceAction.bind(null, s.id)} values={{ name: s.name, summary: s.summary ?? "", active: s.active }} /></div>
        </aside>
      </div>
    </>
  );
}
