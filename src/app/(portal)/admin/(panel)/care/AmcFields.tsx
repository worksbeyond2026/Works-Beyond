import type { FieldDef } from "@/portal/components/delivery/Forms";
import { moneyInput } from "@/portal/server/money";
import { dateInput } from "@/portal/server/validation";

type Opts = { assets: { id: string; name: string }[]; plans: { id: string; name: string; feeMinor: bigint | null; allowance: number }[]; documents: { id: string; reference: string; title: string }[]; settings: { defaultFeeMinor: bigint; defaultAllowance: number; inclusions: string[]; exclusions: string[] } };
type Current = { planId?: string | null; title?: string; feeMinor?: bigint; discountMinor?: bigint; discountReason?: string | null; allowance?: number; inclusions?: string[]; exclusions?: string[]; needsAcceptance?: boolean; documentId?: string | null; startsOn?: Date; version?: number };

/** Fields for a new AMC or new terms. Leaving the fee empty uses the plan's or the global default. */
export function amcFields(o: Opts, c: Current = {}, isNew = true): FieldDef[] {
  const fee = c.feeMinor ?? o.settings.defaultFeeMinor;
  return [
    ...(isNew ? [{ name: "title", label: "Title", value: c.title ?? "", maxLength: 160, placeholder: "Website Care for the client", wide: true } as FieldDef] : []),
    { name: "planId", label: "Plan", type: "select", value: c.planId ?? "", options: [["", "Default plan (global settings)"], ...o.plans.map((p) => [p.id, `${p.name}${p.feeMinor ? ` · ₹${moneyInput(p.feeMinor)}` : ""} · ${p.allowance} updates`] as const)] },
    { name: "fee", label: "Yearly fee before tax (₹)", value: moneyInput(fee), hint: `Global default ₹${moneyInput(o.settings.defaultFeeMinor)}. This client's price is fixed in their terms.` },
    { name: "discount", label: "Discount (₹)", value: c.discountMinor ? moneyInput(c.discountMinor) : "" },
    { name: "discountReason", label: "Why the discount was approved", value: c.discountReason ?? "", maxLength: 300 },
    { name: "allowance", label: "Complimentary minor updates per year", value: String(c.allowance ?? o.settings.defaultAllowance) },
    ...(isNew ? [{ name: "startsOn", label: "First year starts", type: "date", value: dateInput(c.startsOn ?? null), hint: "Empty means today. The year ends on the same date next year." } as FieldDef] : []),
    { name: "inclusions", label: "Included, one per line", type: "textarea", rows: 8, value: (c.inclusions ?? o.settings.inclusions).join("\n"), maxLength: 6000 },
    { name: "exclusions", label: "Not included, one per line", type: "textarea", rows: 5, value: (c.exclusions ?? o.settings.exclusions).join("\n"), maxLength: 4000 },
    { name: "documentId", label: "Signed agreement document", type: "select", value: c.documentId ?? "", options: [["", "None linked"], ...o.documents.map((d) => [d.id, `${d.reference} · ${d.title}`] as const)] },
    { name: "needsAcceptance", label: "The client must accept these terms in the portal before the year starts", type: "checkbox", value: c.needsAcceptance === false ? "" : "on" },
    ...(c.version !== undefined ? [{ name: "version", label: "", type: "hidden", value: String(c.version) } as FieldDef] : []),
  ];
}

export function AssetPicker({ assets, chosen = [] }: { assets: { id: string; name: string; url?: string | null }[]; chosen?: string[] }) {
  if (!assets.length) return <p className="text-sm text-slate">Add the client&apos;s website first, on their page under Websites and assets.</p>;
  return (
    <fieldset className="grid gap-2">
      <legend className="label">Covers</legend>
      {assets.map((a) => <label key={a.id} className="flex items-start gap-3 text-[.95rem]"><input type="checkbox" name="assetIds" value={a.id} defaultChecked={chosen.includes(a.id) || assets.length === 1} className="mt-1 h-4 w-4 accent-[var(--color-orange)]" /><span>{a.name}{a.url ? <span className="block text-sm text-slate">{a.url}</span> : null}</span></label>)}
    </fieldset>
  );
}
