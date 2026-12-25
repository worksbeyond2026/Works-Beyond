import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { commonVariables, meetingVariables } from "@/portal/server/documents/types";
import { PageHead } from "@/portal/components/ui";
import { NewTemplateForm } from "../TemplateForms";
import { createTemplateAction } from "../../documents/actions";
import { VariableList } from "../VariableList";

export const metadata: Metadata = { title: "New template" };

export default async function NewTemplatePage() {
  await requireAdmin();
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/templates" className="hover:text-ink">Templates</Link> <span aria-hidden>/</span> New</nav>
      <PageHead eyebrow="Documents" title="New template" intro="Agreements (service agreement, NDA, SLA, maintenance, retainer and statement of work) should be checked by a lawyer before use." />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <NewTemplateForm action={createTemplateAction} />
        <VariableList groups={[["Everywhere", commonVariables], ["Meeting summaries", meetingVariables]]} />
      </div>
    </>
  );
}
