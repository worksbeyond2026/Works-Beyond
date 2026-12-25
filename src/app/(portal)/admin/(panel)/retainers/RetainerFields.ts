import type { FieldDef } from "@/portal/components/delivery/Forms";
import { retainerServices } from "@/portal/server/deliverables/types";

export type RetainerValues = { title?: string; service?: string; projectId?: string; scope?: string; unitsIncluded?: string; unitLabel?: string; amount?: string; frequency?: string; startDate?: string; endDate?: string; agreementDocumentId?: string; internalNotes?: string };

export function retainerFields(v: RetainerValues, o: { projects: { id: string; name: string; reference: string }[]; documents: { id: string; title: string; reference: string | null }[]; started?: boolean }): FieldDef[] {
  return [
    { name: "title", label: "Title", value: v.title, maxLength: 200, required: true, wide: true, placeholder: "Monthly video editing" },
    { name: "service", label: "Service", type: "select", value: v.service ?? "video-editing", options: retainerServices },
    { name: "frequency", label: "Billing", type: "select", value: v.frequency ?? "MONTHLY", options: [["MONTHLY", "Monthly"], ["QUARTERLY", "Every 3 months"], ["YEARLY", "Yearly"]], hint: o.started ? "Fixed once started." : undefined },
    { name: "amount", label: "Amount per period, before tax (₹)", type: "number", value: v.amount, required: true },
    { name: "startDate", label: "Start date", type: "date", value: v.startDate, required: true, hint: o.started ? "Fixed once started." : "The first invoice is drafted on this date." },
    { name: "endDate", label: "End date", type: "date", value: v.endDate, hint: "Optional. Leave empty to run until cancelled." },
    { name: "unitsIncluded", label: "Included each period", type: "number", value: v.unitsIncluded, hint: "Optional, for usage tracking." },
    { name: "unitLabel", label: "Unit", value: v.unitLabel, maxLength: 40, placeholder: "videos, hours, posts" },
    { name: "scope", label: "What is included (the client sees this)", type: "textarea", value: v.scope, maxLength: 6000, rows: 4 },
    { name: "projectId", label: "Project", type: "select", value: v.projectId ?? "", options: [["", "None"], ...o.projects.map((p) => [p.id, `${p.reference} ${p.name}`] as const)] },
    { name: "agreementDocumentId", label: "Agreement", type: "select", value: v.agreementDocumentId ?? "", options: [["", "None"], ...o.documents.map((d) => [d.id, `${d.reference ?? ""} ${d.title}`.trim()] as const)], hint: "A retainer, maintenance or service agreement in Documents." },
    { name: "internalNotes", label: "Internal notes", type: "textarea", value: v.internalNotes, maxLength: 4000, rows: 3, hint: "Never shown to the client." },
  ];
}
