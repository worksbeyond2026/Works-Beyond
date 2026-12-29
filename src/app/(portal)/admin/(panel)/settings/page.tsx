import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/portal/server/auth/session";
import { getBusinessProfile, taxReady } from "@/portal/server/settings/service";
import { formatPercent } from "@/portal/server/offers/pricing";
import { company } from "@/portal/server/company";
import { PageHead } from "@/portal/components/ui";
import { SettingsForm } from "./SettingsForm";
import { PaymentSettingsForm } from "./PaymentSettingsForm";
import { paymentSettingsAction } from "../invoices/actions";
import { razorpayStatus } from "@/portal/server/payments/razorpay";
import { saveSettingsAction } from "./actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireAdmin();
  const p = await getBusinessProfile();
  const rz = razorpayStatus();
  const razorpay = rz.ok
    ? { ok: true, label: rz.config.mode === "test" ? "Test keys" : "Live keys", note: rz.config.mode === "test" ? `Test mode: no real money moves.${rz.config.webhookSecret ? "" : " Add RAZORPAY_WEBHOOK_SECRET so payments are confirmed even if a client closes the window."}` : `Live payments are approved on the server.${rz.config.webhookSecret ? "" : " Add RAZORPAY_WEBHOOK_SECRET before taking payments."}` }
    : { ok: false, label: "Not set up", note: rz.reason === "live-not-approved" ? "Live keys are present but not approved. Set RAZORPAY_LIVE_APPROVED only after you have decided to take real payments." : rz.reason === "invalid" ? "The key on the server does not look like a Razorpay key." : "Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET to the server environment. Clients can still pay by bank or UPI." };
  return (
    <>
      <PageHead eyebrow="Settings" title="Business settings" intro={taxReady(p) ? `GST is set up at ${formatPercent(p.defaultTaxRateBps!)}%.` : "No tax is added to documents until you record a GST registration below."} actions={<Link href="/admin/settings/care" className="btn btn-light">Client care settings</Link>} />
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]">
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
        <PaymentSettingsForm action={paymentSettingsAction} razorpay={razorpay} values={{ invoiceDueDays: String(p.invoiceDueDays), paymentInstructions: p.paymentInstructions ?? "", upiId: p.upiId ?? "", bankAccountName: p.bankAccountName ?? "", bankName: p.bankName ?? "", bankAccountNumber: p.bankAccountNumber ?? "", bankIfsc: p.bankIfsc ?? "", razorpayEnabled: p.razorpayEnabled, hasQr: !!p.upiQrFileId, version: p.version }} />
      </div>
    </>
  );
}
