import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { signingOptions } from "@/portal/server/signatures/service";
import { documentTypeLabel, legalTypes, type DocumentTypeValue } from "@/portal/server/documents/types";
import { AppError } from "@/portal/server/errors";
import { PageHead } from "@/portal/components/ui";
import { RequestForm } from "./RequestForm";
import { createRequestAction } from "../actions";

export const metadata: Metadata = { title: "Request signatures" };

export default async function NewSignatureRequest({ searchParams }: { searchParams: Promise<{ documentId?: string }> }) {
  const admin = await requireAdmin();
  const { documentId } = await searchParams;
  if (!documentId) notFound();
  let d;
  try {
    d = await signingOptions(admin, documentId.slice(0, 40));
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const latest = d.versions[0];
  const blocked = d.offer ? "Proposals and quotations are accepted by their own link, not signed." : d.signatureRequests[0] ? `${d.signatureRequests[0].reference} already covers this document.` : d.status !== "ISSUED" || !d.sharedVersion ? "Share the document with the client first." : latest?.version !== d.sharedVersion ? "The latest version is not shared yet." : latest?.pdfStatus !== "READY" ? "The PDF is still being made." : null;
  const isLegal = (legalTypes as readonly string[]).includes(d.type);
  const reviewed = !!latest?.templateVersion?.template.legalReviewedAt;
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href={`/admin/documents/${d.id}`} className="hover:text-ink">{d.reference}</Link> <span aria-hidden>/</span> Request signatures</nav>
      <PageHead eyebrow="Signatures" title={`Send ${d.title} for signature`} intro={`${documentTypeLabel[d.type as DocumentTypeValue]} for ${d.client.companyName}, version ${d.sharedVersion ?? "none"}. The exact PDF is fixed now: any change later needs a new version and fresh signatures.`} />
      {isLegal && !reviewed ? <p className="alert alert-error mb-5">This agreement was not made from a legally reviewed template. Have it reviewed before asking clients to sign.</p> : null}
      {blocked ? <p className="alert alert-error">{blocked}</p> : <RequestForm action={createRequestAction} documentId={d.id} contacts={d.client.contacts} />}
    </>
  );
}
