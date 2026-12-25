import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { schedulingOptions } from "@/portal/server/meetings/service";
import { listOfferTemplates } from "@/portal/server/offers/service";
import { PageHead } from "@/portal/components/ui";
import { NewOfferForm } from "./NewOfferForm";
import { createOfferAction } from "../actions";

export const metadata: Metadata = { title: "New proposal or quotation" };

export default async function NewOfferPage({ searchParams }: { searchParams: Promise<{ kind?: string; clientId?: string; projectId?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const [clients, templates] = await Promise.all([schedulingOptions(admin), listOfferTemplates(admin)]);
  const clientId = clients.some((c) => c.id === sp.clientId) ? sp.clientId! : "";
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/offers" className="hover:text-ink">Proposals and quotations</Link> <span aria-hidden>/</span> New</nav>
      <PageHead eyebrow="Sales" title="Start a proposal or quotation" intro="It starts as a private draft. Add lines and terms, preview it, then send it when it is ready." />
      <NewOfferForm action={createOfferAction} clients={clients.map(({ contacts: _c, ...c }) => c)} templates={templates} kind={sp.kind === "PROPOSAL" ? "PROPOSAL" : "QUOTATION"} clientId={clientId} projectId={sp.projectId ?? ""} />
    </>
  );
}
