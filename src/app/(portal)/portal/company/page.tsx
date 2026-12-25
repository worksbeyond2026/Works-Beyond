import type { Metadata } from "next";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnClient } from "@/portal/server/clients/service";
import { StatusBadge } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Company" };

export default async function CompanyPage() {
  const me = await requireClient();
  const c = await getOwnClient(me);
  const rows: [string, string | null][] = [
    ["Company", c.companyName], ["Reference", c.reference], ["Industry", c.industry], ["Website", c.website], ["Email", c.email], ["Phone", c.phone],
    ["Address", c.addressLine1 || c.city ? [c.addressLine1, c.addressLine2, c.city, c.state, c.postalCode, c.country === "IN" ? "India" : c.country].filter(Boolean).join(", ") : null], ["GSTIN", c.gstin],
  ];
  return (
    <>
      <p className="eyebrow">Company</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">{c.companyName}</h1>
      <p className="mt-2 text-slate">These details appear on your proposals and invoices. To change them, contact your Works Beyond team.</p>
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="card p-6 md:p-8">
          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {rows.map(([k, v]) => <div key={k}><dt className="text-sm text-slate">{k}</dt><dd className="mt-1 break-words font-medium">{v || <span className="text-mist">Not added</span>}</dd></div>)}
          </dl>
        </section>
        <section className="card p-6">
          <h2 className="text-lg font-semibold">People with access</h2>
          <ul className="mt-4 grid gap-3">
            {c.contacts.map((p) => (
              <li key={p.id} className="rounded-2xl bg-panel p-4">
                <p className="font-semibold">{p.name}{p.isPrimary ? <span className="ml-2 text-xs font-bold uppercase tracking-wider text-ember">Primary</span> : null}</p>
                <p className="truncate text-sm text-slate">{p.email}</p>
                <div className="mt-2"><StatusBadge status={p.status} /></div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
