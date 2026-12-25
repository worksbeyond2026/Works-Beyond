import type { Metadata } from "next";
import { requireAdmin } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { CLIENT_FILTERS } from "@/portal/server/care/export";
import { PageHead } from "@/portal/components/ui";
import { CareNav } from "../CareNav";

export const metadata: Metadata = { title: "Excel export" };

export default async function ExportPage() {
  await requireAdmin();
  const clients = await db.client.findMany({ select: { id: true, companyName: true, reference: true }, orderBy: { companyName: "asc" }, take: 500 });
  return (
    <>
      <PageHead eyebrow="Client care" title="Excel export" intro="One workbook with a sheet each for clients, websites, domains, hosting, AMC, renewals, maintenance, update requests, invoices and payments. Every sheet carries the client reference. Passwords, codes, keys, signatures and internal notes are never included. Each export is logged." />
      <CareNav active="export" />
      <form action="/api/admin/care/export" method="get" className="card grid max-w-3xl gap-5 p-6 md:p-8">
        <fieldset className="grid gap-2"><legend className="label">Clients</legend>
          {[...CLIENT_FILTERS, ["selected", "Only the clients ticked below"] as const].map(([v, l], i) => <label key={v} className="flex items-center gap-3 text-[.95rem]"><input type="radio" name="filter" value={v} defaultChecked={i === 0} className="h-4 w-4 accent-[var(--color-orange)]" />{l}</label>)}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Registered from<input type="date" name="from" className="input" /></label>
          <label className="grid gap-1 text-sm font-semibold">Registered to<input type="date" name="to" className="input" /></label>
        </div>
        <details className="rounded-2xl bg-panel p-4"><summary className="cursor-pointer font-semibold">Choose clients ({clients.length})</summary>
          <div className="mt-3 grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">{clients.map((c) => <label key={c.id} className="flex items-start gap-3 text-[.95rem]"><input type="checkbox" name="ids" value={c.id} className="mt-1 h-4 w-4 accent-[var(--color-orange)]" /><span>{c.companyName}<span className="block text-xs text-slate">{c.reference}</span></span></label>)}</div>
        </details>
        <div><button className="btn btn-orange">Download Excel workbook</button></div>
      </form>
    </>
  );
}
