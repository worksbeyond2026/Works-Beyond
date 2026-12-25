import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listServices } from "@/portal/server/catalogue/service";
import { formatMoney } from "@/portal/server/money";
import { PageHead } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Services" };

const per = { ONE_TIME: "", MONTHLY: " / month", HOURLY: " / hour" } as const;

export default async function ServicesPage() {
  const admin = await requireAdmin();
  const services = await listServices(admin);
  return (
    <>
      <PageHead eyebrow="Catalogue" title="Services and packages" intro="Your services and the packages you sell. Prices here are used for proposals and quotations in later phases; nothing is shown publicly." />
      <div className="grid gap-4 md:grid-cols-2">
        {services.map((s, i) => {
          const priced = s.packages.filter((p) => p.active && p.priceMinor !== null);
          const from = priced.length ? priced.reduce((a, p) => (p.priceMinor! < a.priceMinor! ? p : a)) : null;
          return (
            <Link key={s.id} href={`/admin/services/${s.id}`} className={`card group flex flex-col p-6 transition-transform duration-300 hover:-translate-y-0.5 ${s.active ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="text-sm font-bold tabular-nums text-ember">{String(i + 1).padStart(2, "0")}</span>
                {!s.active ? <span className="badge bg-panel text-slate">Hidden</span> : null}
              </div>
              <h2 className="mt-3 text-xl font-semibold group-hover:text-ember">{s.name}</h2>
              {s.summary ? <p className="mt-1 line-clamp-2 text-sm text-slate">{s.summary}</p> : null}
              <div className="mt-auto flex flex-wrap gap-x-6 gap-y-1 pt-5 text-sm">
                <span><strong>{s.packages.filter((p) => p.active).length}</strong> <span className="text-slate">active packages</span></span>
                <span><strong>{s._count.projects}</strong> <span className="text-slate">projects</span></span>
                <span className="text-slate">{from ? `From ${formatMoney(from.priceMinor, from.currency)}${per[from.billingType]}` : "No prices yet"}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
