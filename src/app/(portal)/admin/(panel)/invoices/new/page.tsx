import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { schedulingOptions } from "@/portal/server/meetings/service";
import { invoiceableOffers } from "@/portal/server/billing/service";
import { PageHead } from "@/portal/components/ui";
import { NewInvoiceForm } from "./NewInvoiceForm";
import { createInvoiceAction } from "../actions";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ clientId?: string; offerId?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const [clients, offers] = await Promise.all([schedulingOptions(admin), invoiceableOffers(admin)]);
  const offer = offers.find((o) => o.id === sp.offerId);
  const clientId = offer?.clientId ?? (clients.some((c) => c.id === sp.clientId) ? sp.clientId! : "");
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/invoices" className="hover:text-ink">Invoices</Link> <span aria-hidden>/</span> New</nav>
      <PageHead eyebrow="Billing" title="Start an invoice" intro="It starts as a private draft without a number. The number is given when you issue it, so the series has no gaps." />
      <NewInvoiceForm action={createInvoiceAction} clients={clients.map(({ contacts: _c, ...c }) => c)} offers={offers} clientId={clientId} offerId={offer?.id ?? ""} />
    </>
  );
}
