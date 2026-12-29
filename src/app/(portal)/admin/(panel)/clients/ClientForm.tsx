"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "./actions";

const SERVICES: [string, string][] = [
  ["branding", "Branding"], ["ui-ux-design", "UI/UX design"], ["websites", "Websites"], ["mobile-apps", "Mobile apps"],
  ["software", "Custom software"], ["ai-automation", "AI automation"], ["video-editing", "Video editing"], ["digital-marketing", "Digital marketing"],
];

export type ClientValues = Partial<Record<
  "companyName" | "industry" | "businessType" | "description" | "whatsapp" | "relationshipSince" | "website" | "phone" | "altPhone" | "addressLine1" | "addressLine2" | "city" | "state" | "postalCode" |
  "country" | "gstin" | "registrationNumber" | "source" | "preferredChannel" | "internalNotes", string | null
>> & { servicesRequested?: string[]; version?: number };

type Props =
  | { mode: "create"; action: (s: FormState, f: FormData) => Promise<FormState>; values?: undefined }
  | { mode: "edit"; action: (s: FormState, f: FormData) => Promise<FormState>; values: ClientValues };

export function ClientForm(props: Props) {
  const [state, formAction] = useActionState(props.action, null);
  const [confirm, setConfirm] = useState(false);
  // After an error, refill from what was submitted; otherwise from the saved record.
  const echoed = state && !state.ok ? state.values : undefined;
  const v: ClientValues & Record<string, unknown> = echoed ? { ...props.values, ...echoed, servicesRequested: (echoed.servicesRequested as string[] | undefined) ?? [] } : (props.values ?? {});
  const text = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const input = (name: keyof ClientValues, label: string, opts: { type?: string; required?: boolean; hint?: string; autoComplete?: string; placeholder?: string } = {}) => (
    <Field name={name} label={label} error={err(name)} hint={opts.hint} required={opts.required}>
      <input id={name} name={name} type={opts.type ?? "text"} required={opts.required} defaultValue={(v[name] as string | null | undefined) ?? ""} autoComplete={opts.autoComplete ?? "off"} placeholder={opts.placeholder}
        className="input" aria-invalid={Boolean(err(name))} aria-describedby={err(name) ? `${name}-error` : undefined} />
    </Field>
  );

  const create = props.mode === "create";
  const businessMore = (
    <>
          {input("industry", "Industry", { placeholder: "Food and bakery" })}
          {input("businessType", "Business type", { placeholder: "Private limited, partnership, sole owner" })}
          {input("whatsapp", "WhatsApp number", { type: "tel", hint: "With the country code, for renewal reminders." })}
          {input("relationshipSince", "Client since", { type: "date", hint: "When the relationship started, if before registering here." })}
          {input("website", "Website", { type: "url", placeholder: "https://" })}
          {input("phone", "Business phone", { type: "tel" })}
          {input("altPhone", "Alternate phone", { type: "tel" })}
          <Field name="preferredChannel" label="Preferred communication">
            <select id="preferredChannel" name="preferredChannel" defaultValue={v.preferredChannel ?? "EMAIL"} className="input">
              <option value="EMAIL">Email</option><option value="PHONE">Phone</option><option value="WHATSAPP">WhatsApp</option>
            </select>
          </Field>
          {input("source", "How they found us", { placeholder: "Google, referral, Instagram" })}
    </>
  );
  const box = create ? "border-t border-line pt-5" : "card p-5 md:p-6";
  const rest = (
    <>
      <section className={box} aria-labelledby="billing-h">
        <h2 id="billing-h" className="text-lg font-semibold">Billing and tax</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {input("addressLine1", "Address line 1")}
          {input("addressLine2", "Address line 2")}
          {input("city", "City")}
          {input("state", "State")}
          {input("postalCode", "Postal code")}
          <Field name="country" label="Country">
            <select id="country" name="country" defaultValue={v.country ?? "IN"} className="input">
              <option value="IN">India</option><option value="AE">United Arab Emirates</option><option value="US">United States</option><option value="GB">United Kingdom</option>
              <option value="SG">Singapore</option><option value="AU">Australia</option><option value="CA">Canada</option>
            </select>
          </Field>
          {input("gstin", "GSTIN", { hint: "Optional. 15 characters, for GST invoices." })}
          {input("registrationNumber", "Company registration number", { hint: "Optional. CIN, LLPIN or similar." })}
        </div>
      </section>

      <section className={box} aria-labelledby="about-h">
        <h2 id="about-h" className="text-lg font-semibold">About the business</h2>
        <textarea id="description" name="description" aria-labelledby="about-h" defaultValue={text("description")} className="input mt-4" maxLength={1000} rows={3} placeholder="What the business does, in a sentence or two." />
        {err("description") ? <p className="field-error">{err("description")}</p> : null}
      </section>

      <section className={box} aria-labelledby="notes-h">
        <h2 id="notes-h" className="text-lg font-semibold">Internal notes</h2>
        <p className="mt-1 text-sm text-slate">Only you see these. The client never sees them.</p>
        <textarea id="internalNotes" name="internalNotes" aria-label="Internal notes" defaultValue={v.internalNotes ?? ""} className="input mt-4" maxLength={4000} />
      </section>
    </>
  );
  return (
    <form action={formAction} className="grid gap-5" noValidate>
      {props.mode === "edit" ? <input type="hidden" name="version" value={v.version} /> : null}
      {confirm ? <input type="hidden" name="confirmSimilar" value="1" /> : null}

      {props.mode === "create" ? (
        <section className="card p-5 md:p-6" aria-labelledby="contact-h">
          <h2 id="contact-h" className="text-lg font-semibold">Primary contact</h2>
          <p className="mt-1 text-sm text-slate">This person receives the welcome message and the secure links you send.</p>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <Field name="contactName" label="Full name" required error={err("contactName")}><input id="contactName" name="contactName" defaultValue={text("contactName")} required className="input" aria-invalid={Boolean(err("contactName"))} autoComplete="off" /></Field>
            <Field name="contactEmail" label="Email" required error={err("contactEmail")}><input id="contactEmail" name="contactEmail" defaultValue={text("contactEmail")} type="email" required className="input" aria-invalid={Boolean(err("contactEmail"))} autoComplete="off" /></Field>
            <Field name="contactPhone" label="Phone" error={err("contactPhone")}><input id="contactPhone" name="contactPhone" defaultValue={text("contactPhone")} type="tel" className="input" aria-invalid={Boolean(err("contactPhone"))} autoComplete="off" /></Field>
            <Field name="contactWhatsapp" label="WhatsApp" error={err("contactWhatsapp")} hint="If different from the phone."><input id="contactWhatsapp" name="contactWhatsapp" defaultValue={text("contactWhatsapp")} type="tel" className="input" aria-invalid={Boolean(err("contactWhatsapp"))} autoComplete="off" /></Field>
            <Field name="designation" label="Designation" error={err("designation")}><input id="designation" name="designation" defaultValue={text("designation")} className="input" placeholder="Founder, Marketing head" autoComplete="off" /></Field>
          </div>
        </section>
      ) : null}

      <section className="card p-5 md:p-6" aria-labelledby="company-h">
        <h2 id="company-h" className="text-lg font-semibold">Business</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {input("companyName", "Company or business name", { required: true })}
          {create ? null : businessMore}
        </div>
        <fieldset className="mt-6">
          <legend className="label">Services requested</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {SERVICES.map(([slug, name]) => (
              <label key={slug} className="cursor-pointer">
                <input type="checkbox" name="servicesRequested" value={slug} defaultChecked={v.servicesRequested?.includes(slug)} className="peer sr-only" />
                <span className="inline-flex rounded-full bg-panel px-4 py-2 text-sm font-medium ring-1 ring-line transition-colors peer-checked:bg-ink peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-orange">{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      {create ? (
        <details className="card group p-5 md:p-6" open={Boolean(state && !state.ok)}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <span><span className="block text-lg font-semibold">More details <span className="font-normal text-slate">(optional)</span></span><span className="mt-1 block text-sm text-slate">Address, GST, phones and the rest. The client fills these in through the onboarding link, so you can leave them empty.</span></span>
            <span aria-hidden className="grid h-8 w-8 flex-none place-items-center rounded-full bg-panel text-lg transition-transform group-open:rotate-45">+</span>
          </summary>
          <div className="mt-5 grid gap-5 md:grid-cols-2">{businessMore}</div>
          <div className="mt-5 grid gap-5">{rest}</div>
        </details>
      ) : rest}

      {state && !state.ok && "similar" in state && state.similar?.length ? (
        <div role="alert" className="alert alert-error">
          <p>{state.error}</p>
          <ul className="mt-2 list-disc pl-5">{state.similar.map((s) => <li key={s.id}><Link href={`/admin/clients/${s.id}`} className="underline" target="_blank">{s.companyName} ({s.reference})</Link></li>)}</ul>
          <label className="mt-3 flex items-center gap-2 font-semibold"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> This is a different business. Register it anyway.</label>
        </div>
      ) : (
        <FormAlert state={state} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        {props.mode === "create" ? (
          <span className="text-sm text-slate">Next you can send the welcome message by WhatsApp and email.</span>
        ) : <span />}
        <SubmitButton className="btn btn-orange" pendingText="Saving">{props.mode === "create" ? "Register client" : "Save changes"}</SubmitButton>
      </div>
    </form>
  );
}
