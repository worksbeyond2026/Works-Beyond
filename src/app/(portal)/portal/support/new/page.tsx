import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { uploadLimit } from "@/portal/server/files/service";
import { supportCategories } from "@/portal/server/deliverables/types";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { openSupportAction } from "../../delivery-actions";

export const metadata: Metadata = { title: "New support request" };

export default async function NewSupportRequest() {
  const me = await requireClient();
  const projects = await db.project.findMany({ where: { clientId: me.clientId, status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true } });
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/support" className="hover:text-ink">Support</Link> <span aria-hidden>/</span> New request</nav>
      <p className="eyebrow">Help</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">How can we help?</h1>
      <section className="card mt-6 max-w-3xl p-6 md:p-8">
        <SimpleForm idPrefix="sr" action={openSupportAction} submit="Send request" tone="btn-orange" pendingText="Sending" columns={2}
          fields={[
            { name: "category", label: "About", type: "select", options: supportCategories },
            { name: "projectId", label: "Project", type: "select", options: [["", "Not about a project"], ...projects.map((p) => [p.id, p.name] as const)] },
            { name: "subject", label: "Subject", maxLength: 160, required: true, wide: true },
            { name: "body", label: "Details", type: "textarea", maxLength: 8000, rows: 7, required: true, hint: "Include links, page names or steps to repeat a problem." },
          ]}
          extra={<FileUploader purpose="support" maxMb={Math.round(uploadLimit("support") / 1024 / 1024)} mode="attach" label="Attach files" />} />
      </section>
    </>
  );
}
