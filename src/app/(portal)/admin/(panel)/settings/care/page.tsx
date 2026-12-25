import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { careSettings, listPlans } from "@/portal/server/care/common";
import { TEMPLATE_VARIABLES, templateKeyLabel, type TemplateKey } from "@/portal/server/care/types";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { PageHead } from "@/portal/components/ui";
import { Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { careSettingsAction, createPlanAction, templateAction, updatePlanAction } from "../../care/actions";
import { CareNav } from "../../care/CareNav";

export const metadata: Metadata = { title: "Care settings" };
const DONE: Record<string, string> = { settings: "Saved. New AMC offers use these defaults; agreements already offered or accepted keep their own terms.", template: "Template saved.", plan: "Plan saved." };

export default async function CareSettingsPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const { done } = await searchParams;
  const [s, plans] = await Promise.all([careSettings(), listPlans(admin)]);
  const planFields = (p?: (typeof plans)[number]) => [
    { name: "name", label: "Name", value: p?.name ?? "", required: true, maxLength: 80 },
    { name: "fee", label: "Yearly fee (₹)", value: p?.feeMinor ? moneyInput(p.feeMinor) : "", hint: "Empty uses the global default." },
    { name: "allowance", label: "Complimentary updates per year", value: String(p?.allowance ?? s.defaultAllowance) },
    { name: "description", label: "Description", value: p?.description ?? "", maxLength: 500 },
    { name: "inclusions", label: "Included, one per line", type: "textarea" as const, rows: 6, value: (p?.inclusions ?? s.inclusions).join("\n") },
    { name: "exclusions", label: "Not included, one per line", type: "textarea" as const, rows: 4, value: (p?.exclusions ?? s.exclusions).join("\n") },
    ...(p ? [{ name: "active", label: "Offered for new AMCs", type: "checkbox" as const, value: p.active ? "on" : "" }] : []),
  ];
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/settings" className="hover:text-ink">Settings</Link> <span aria-hidden>/</span> Client care</nav>
      <PageHead eyebrow="Settings" title="Client care" intro="Defaults for new AMC offers, renewal reminders, website checks and message templates." />
      <CareNav active="settings" />
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-6 md:p-8" aria-labelledby="df-h">
          <h2 id="df-h" className="text-xl font-semibold">Defaults</h2>
          <p className="mt-1 text-sm text-slate">Changing the fee never changes an agreement already offered, an issued invoice or a paid year.</p>
          <div className="mt-5"><SimpleForm idPrefix="cs" action={careSettingsAction} submit="Save defaults" columns={2} fields={[
            { name: "defaultFee", label: "Default yearly AMC fee (₹)", value: moneyInput(s.defaultFeeMinor), required: true },
            { name: "defaultAllowance", label: "Complimentary minor updates per year", value: String(s.defaultAllowance), required: true },
            { name: "reminderOffsets", label: "Alert me this many days before a renewal", value: s.reminderOffsets.join(", "), hint: "For example 30, 15, 7, 3, 1, 0" },
            { name: "clientReminderOffsets", label: "Email the client automatically, days before", value: s.clientReminderOffsets.join(", "), hint: "Empty: the client is only reminded when you send one." },
            { name: "monitorHours", label: "Hours between website checks", value: String(s.monitorHours) },
            { name: "minorDefinition", label: "What one minor update is", type: "textarea", rows: 4, value: s.minorDefinition, required: true },
            { name: "inclusions", label: "Standard inclusions, one per line", type: "textarea", rows: 8, value: s.inclusions.join("\n") },
            { name: "exclusions", label: "Standard exclusions, one per line", type: "textarea", rows: 5, value: s.exclusions.join("\n") },
          ]} /></div>
        </section>
        <section className="card p-6 md:p-8" aria-labelledby="pl-h">
          <h2 id="pl-h" className="text-xl font-semibold">Plans</h2>
          <ul className="mt-4 grid gap-3">{plans.map((p) => <li key={p.id} className="rounded-2xl bg-panel p-4"><p className="font-semibold">{p.name}{p.active ? "" : " (not offered)"}</p><p className="text-sm text-slate">{p.feeMinor ? formatMoney(p.feeMinor) : `Default fee, ${formatMoney(s.defaultFeeMinor)}`} · {p.allowance} updates · used by {p._count.agreements}</p><div className="mt-3"><Reveal label="Edit"><SimpleForm idPrefix={`pl-${p.id}`} action={updatePlanAction.bind(null, p.id)} submit="Save plan" fields={planFields(p)} /></Reveal></div></li>)}</ul>
          <div className="mt-4"><Reveal label="New plan" tone="btn-dark"><SimpleForm idPrefix="pl-new" action={createPlanAction} submit="Create plan" fields={planFields()} /></Reveal></div>
        </section>
      </div>
      <section className="card mt-6 p-6 md:p-8" aria-labelledby="tp-h">
        <h2 id="tp-h" className="text-xl font-semibold">Message templates</h2>
        <p className="mt-1 text-sm text-slate">Variables you can use: {TEMPLATE_VARIABLES.map((v) => `{${v}}`).join(" ")}. Each message can be edited again before it is sent.</p>
        <div className="mt-5 grid gap-3">
          {(Object.keys(s.templates) as TemplateKey[]).map((k) => (
            <details key={k} id={`t-${k}`} className="rounded-2xl bg-panel p-5">
              <summary className="cursor-pointer font-semibold">{templateKeyLabel[k]}</summary>
              <div className="mt-4"><SimpleForm idPrefix={`tp-${k}`} action={templateAction} submit="Save template" fields={[
                { name: "key", label: "", type: "hidden", value: k },
                { name: "subject", label: "Email subject", value: s.templates[k].subject, maxLength: 200 },
                { name: "body", label: "Email message", type: "textarea", rows: 7, value: s.templates[k].body, maxLength: 4000 },
                { name: "whatsapp", label: "WhatsApp message", type: "textarea", rows: 4, value: s.templates[k].whatsapp, maxLength: 1500 },
              ]} /></div>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
