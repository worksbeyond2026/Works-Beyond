import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getTemplate, previewHtml } from "@/portal/server/documents/service";
import { variablesIn } from "@/portal/server/documents/markup";
import { commonVariables, documentTypeLabel, legalTypes, meetingVariables } from "@/portal/server/documents/types";
import { AppError } from "@/portal/server/errors";
import { formatDate } from "@/portal/components/ui";
import { saveTemplateAction } from "../../documents/actions";
import { EditTemplateForm, TemplateFlags } from "../TemplateForms";
import { VariableList } from "../VariableList";

export const metadata: Metadata = { title: "Template" };

export default async function TemplatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; created?: string; saved?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  let t;
  try {
    t = await getTemplate(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const current = t.versions[0]!;
  const editing = sp.tab === "edit";
  const legal = legalTypes.includes(t.type);
  const preview = previewHtml(current.body);
  const known = new Set([...commonVariables, ...meetingVariables].map(([k]) => k));
  const unknown = variablesIn(current.body).filter((v) => !known.has(v));

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/templates" className="hover:text-ink">Templates</Link> <span aria-hidden>/</span> {t.name}</nav>
      {sp.created ? <p role="status" className="alert alert-success mb-5">Template created.</p> : null}
      {sp.saved ? <p role="status" className="alert alert-success mb-5">Saved as version {current.version}. Documents made earlier keep their wording.</p> : null}
      <header className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow">{documentTypeLabel[t.type]} · version {current.version}</p>
          <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold leading-[1.05]">{t.name}</h1>
          {t.description ? <p className="mt-2 text-slate">{t.description}</p> : null}
        </div>
      </header>
      {legal && !t.legalReviewedAt ? <p className="alert alert-error mb-5">This agreement template has not been legally reviewed. Have a lawyer check the wording before sharing documents made from it.</p> : null}
      {unknown.length ? <p className="alert alert-info mb-5">Unknown variables will show as &ldquo;Not recorded&rdquo;: {unknown.map((u) => `{{${u}}}`).join(", ")}</p> : null}

      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Template views">
            <Link href={`/admin/templates/${t.id}`} role="tab" aria-selected={!editing} className={`btn btn-sm ${!editing ? "btn-dark" : "btn-light"}`}>Preview with sample data</Link>
            <Link href={`/admin/templates/${t.id}?tab=edit`} role="tab" aria-selected={editing} className={`btn btn-sm ${editing ? "btn-dark" : "btn-light"}`}>Edit</Link>
          </div>
          <section className="card p-6 md:p-8">
            {editing ? <EditTemplateForm action={saveTemplateAction.bind(null, t.id)} body={current.body} /> : <div className="doc-prose" dangerouslySetInnerHTML={{ __html: preview.html }} />}
          </section>
        </div>
        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="st-h">
            <h2 id="st-h" className="text-lg font-semibold">Status</h2>
            <p className="mt-2 text-sm text-slate">{t.active ? "Active: available for new documents." : "Inactive: hidden when creating documents."}{legal ? (t.legalReviewedAt ? ` Legally reviewed ${formatDate(t.legalReviewedAt)}.` : " Not legally reviewed.") : ""}</p>
            <TemplateFlags id={t.id} active={t.active} legal={legal} reviewed={!!t.legalReviewedAt} />
          </section>
          <section className="card p-6" aria-labelledby="vh-h">
            <h2 id="vh-h" className="text-lg font-semibold">Version history</h2>
            <ol className="mt-4 grid gap-3">
              {t.versions.map((v) => (
                <li key={v.id} className="rounded-2xl bg-panel p-4 text-sm">
                  <p className="font-semibold">Version {v.version}</p>
                  <p className="text-slate">{formatDate(v.createdAt, true)} · used by {v._count.documents} document{v._count.documents === 1 ? "" : "s"}</p>
                  {v.changeNote ? <p className="mt-1">{v.changeNote}</p> : null}
                </li>
              ))}
            </ol>
          </section>
          {editing ? <VariableList groups={[["Everywhere", commonVariables], ["Meeting summaries", meetingVariables]]} used={variablesIn(current.body)} /> : null}
        </aside>
      </div>
    </>
  );
}
