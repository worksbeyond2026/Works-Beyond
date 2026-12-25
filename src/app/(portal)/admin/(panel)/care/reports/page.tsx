import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listReports } from "@/portal/server/care/maintenance";
import { reportKindLabel } from "@/portal/server/care/types";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";
import { CareNav } from "../CareNav";

export const metadata: Metadata = { title: "Care reports" };

export default async function ReportsPage() {
  const admin = await requireAdmin();
  const rows = await listReports(admin);
  return (
    <>
      <PageHead eyebrow="Client care" title="Care reports" intro="Built only from recorded work and checks. Monthly drafts appear on the first of each month for clients with an AMC; add a summary and publish. Draft one any time from a client's Website care tab." />
      <CareNav active="reports" />
      {rows.length ? (
        <ul className="grid gap-3">{rows.map((r) => <li key={r.id}><Link href={`/admin/care/reports/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto] md:items-center"><span><span className="block text-xs font-bold uppercase tracking-wider text-slate">{r.reference} · {reportKindLabel[r.kind]}</span><span className="mt-1 block text-lg font-semibold">{r.client.companyName}</span><span className="text-sm text-slate">{formatDate(r.periodStart)} to {formatDate(r.periodEnd)}</span></span><StatusBadge status={r.status === "PUBLISHED" ? "SENT" : "DRAFT"} label={r.status === "PUBLISHED" ? "Published" : "Draft"} /></Link></li>)}</ul>
      ) : <div className="card"><EmptyState title="No reports yet" body="Open a client, choose Website care, and draft a report for any period." /></div>}
    </>
  );
}
