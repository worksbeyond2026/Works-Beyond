import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listTemplates } from "@/portal/server/documents/service";
import { schedulingOptions } from "@/portal/server/meetings/service";
import { documentTypeLabel, legalTypes } from "@/portal/server/documents/types";
import { PageHead } from "@/portal/components/ui";
import { NewDocumentForm } from "../DocumentForms";
import { createDocumentAction } from "../actions";

export const metadata: Metadata = { title: "New document" };

export default async function NewDocumentPage({ searchParams }: { searchParams: Promise<{ clientId?: string; projectId?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const [clients, templates] = await Promise.all([schedulingOptions(admin), listTemplates(admin)]);
  const active = templates.filter((t) => t.active && t.type !== "MEETING_SUMMARY");
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/documents" className="hover:text-ink">Documents</Link> <span aria-hidden>/</span> New</nav>
      <PageHead eyebrow="Documents" title="New document" intro="The client's details fill in automatically. You can edit the text before sharing, and the client only sees it once you share it." />
      <NewDocumentForm action={createDocumentAction}
        clients={clients.map((c) => ({ id: c.id, companyName: c.companyName, reference: c.reference, projects: c.projects }))}
        templates={active.map((t) => ({ id: t.id, name: t.name, typeLabel: documentTypeLabel[t.type], legal: legalTypes.includes(t.type), reviewed: !!t.legalReviewedAt }))}
        initial={{ clientId: clients.some((c) => c.id === sp.clientId) ? sp.clientId! : "", projectId: sp.projectId ?? "" }} />
      <p className="hint mt-4">Meeting summaries are created from the meeting page after you record its notes. <Link href="/admin/templates" className="font-semibold text-ink underline">Manage templates</Link></p>
    </>
  );
}
