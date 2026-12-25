import type { Metadata } from "next";
import { requireAdmin } from "@/server/auth/session";
import { getBusinessProfile, taxReady } from "@/server/settings/service";
import { formatPercent } from "@/server/offers/pricing";
import { company } from "@/server/company";
import { PageHead } from "@/components/ui";
import { SettingsForm } from "./SettingsForm";
import { saveSettingsAction } from "./actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireAdmin();
  const p = await getBusinessProfile();
  return (
    <>
      <PageHead eyebrow="Settings" title="Business settings" intro={taxReady(p) ? `GST is set up at ${formatPercent(p.defaultTaxRateBps!)}%.` : "No tax is added to documents until you record a GST registration below."} />
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <SettingsForm action={saveSettingsAction} values={{ legalName: p.legalName ?? "", gstin: p.gstin ?? "", state: p.state ?? "", taxRegistered: p.taxRegistered, taxRate: p.defaultTaxRateBps !== null ? formatPercent(p.defaultTaxRateBps) : "", offerValidityDays: String(p.offerValidityDays), defaultTerms: p.defaultTerms ?? "", defaultPaymentTerms: p.defaultPaymentTerms ?? "", version: p.version }} />
        <aside className="card content-start p-6">
          <h2 className="text-lg font-semibold">On every document</h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div><dt className="text-slate">Name</dt><dd className="font-medium">{company.name}</dd></div>
            <div><dt className="text-slate">Email</dt><dd className="font-medium">{company.email}</dd></div>
            <div><dt className="text-slate">Phone</dt><dd className="font-medium">{company.phone}</dd></div>
            <div><dt className="text-slate">Website</dt><dd className="font-medium">{company.website}</dd></div>
          </dl>
          <p className="hint mt-4">No address or registration numbers are printed unless you add them here.</p>
        </aside>
      </div>
    </>
  );
}
