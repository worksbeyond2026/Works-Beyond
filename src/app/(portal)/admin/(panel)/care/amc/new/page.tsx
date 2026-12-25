import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { amcFormOptions } from "@/portal/server/care/amc";
import { PageHead } from "@/portal/components/ui";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { createAgreementAction } from "../../actions";
import { AssetPicker, amcFields } from "../../AmcFields";

export const metadata: Metadata = { title: "New AMC" };

export default async function NewAmcPage({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  const admin = await requireAdmin();
  const { clientId } = await searchParams;
  const client = clientId ? await db.client.findUnique({ where: { id: clientId }, select: { id: true, companyName: true } }) : null;
  if (!client) notFound();
  const o = await amcFormOptions(admin, client.id);
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href={`/admin/clients/${client.id}`} className="hover:text-ink">{client.companyName}</Link> <span aria-hidden>/</span> New AMC</nav>
      <PageHead eyebrow="Client care" title="New annual maintenance" intro="Saved as a draft. Send it when ready; the year starts once its invoice is paid and, if required, the client accepts the terms." />
      <section className="card max-w-3xl p-6 md:p-8">
        <SimpleForm idPrefix="amc" action={createAgreementAction.bind(null, client.id)} submit="Save draft AMC" columns={2} fields={amcFields(o)} extra={<AssetPicker assets={o.assets} />} />
      </section>
    </>
  );
}
