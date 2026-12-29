"use client";
import { useActionState, useState, useTransition } from "react";
import { createLinkAction, revokeLinkAction, whatsappOpenedAction, type NewLink } from "./link-actions";
import { SubmitButton } from "@/portal/components/forms";
import type { ActionResult } from "@/portal/server/errors";

type Row = { id: string; label: string; target: string; state: "open" | "done" | "expired" | "cancelled"; contact: string | null; created: string; expires: string; opened: string | null; openCount: number; emailed: boolean; whatsapp: boolean };
type Option = { id: string; name: string };
type Group = { purpose: string; label: string; options: (Option & { contactIds?: string[] })[] };

const STATE: Record<Row["state"], { text: string; cls: string }> = {
  open: { text: "Active", cls: "bg-[#eef7f1] text-[#1f7a46]" },
  done: { text: "Done", cls: "bg-[#eef3fb] text-[#2856a3]" },
  expired: { text: "Expired", cls: "bg-panel text-slate" },
  cancelled: { text: "Cancelled", cls: "bg-panel text-slate" },
};

/**
 * Send one record to the client by link: a quotation, an agreement to sign, an invoice, work to review,
 * a change, an onboarding form or a file. `preset` ("PURPOSE:id") preselects it when coming from that record.
 */
export function LinksSection({ clientId, contacts, groups, rows, preset }: { clientId: string; contacts: (Option & { reachable: boolean })[]; groups: Group[]; rows: Row[]; preset?: string }) {
  const [state, action] = useActionState<ActionResult<NewLink> | null, FormData>(createLinkAction, null);
  const created = state?.ok ? state.data : null;
  const all = groups.flatMap((g) => g.options.map((o) => ({ ...o, value: `${g.purpose}:${o.id}`, purpose: g.purpose })));
  const [what, setWhat] = useState(all.some((o) => o.value === preset) ? preset! : all[0]?.value ?? "");
  const chosen = all.find((o) => o.value === what);
  // Only a signer may get a signing link; anything but a file is answered by a named person.
  const people = chosen?.contactIds ? contacts.filter((c) => chosen.contactIds!.includes(c.id)) : contacts;
  const isFile = chosen?.purpose === "FILE";
  return (
    <div className="grid gap-6">
      {all.length ? (
        <form action={action} className="grid gap-4 rounded-2xl bg-panel p-5">
          <input type="hidden" name="clientId" value={clientId} />
          <p className="font-semibold">Send by link</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><label htmlFor="ln-what" className="label">What to send</label>
              <select id="ln-what" name="what" required className="input" value={what} onChange={(e) => setWhat(e.target.value)}>
                {groups.map((g) => <optgroup key={g.purpose} label={g.label}>{g.options.map((o) => <option key={o.id} value={`${g.purpose}:${o.id}`}>{o.name}</option>)}</optgroup>)}
              </select>
            </div>
            <div><label htmlFor="ln-contact" className="label">Send to</label>
              <select id="ln-contact" name="contactId" className="input" key={what}>
                {isFile ? <option value="">Nobody yet (copy the link)</option> : null}
                {people.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {!people.length ? <p className="hint">{chosen?.contactIds ? "None of the signers can get a link." : "Add a contact to this client first."}</p> : null}
            </div>
            <div><label htmlFor="ln-days" className="label">Works for</label><select id="ln-days" name="days" defaultValue="30" className="input"><option value="7">7 days</option><option value="30">30 days</option><option value="60">60 days</option><option value="90">90 days</option></select></div>
            <label className="flex items-center gap-3 text-sm font-medium sm:col-span-2"><input type="checkbox" name="email" className="h-4 w-4 accent-[var(--color-orange)]" /> Also email it to them</label>
          </div>
          {state && !state.ok ? <p role="alert" className="alert alert-error">{state.error}</p> : null}
          <SubmitButton pendingText="Creating">Create link</SubmitButton>
        </form>
      ) : <p className="text-sm text-slate">Nothing to send yet. Quotations, agreements to sign, invoices, work to review, onboarding forms and files of this client appear here once they are ready.</p>}

      {created ? <Created clientId={clientId} link={created} /> : null}

      {rows.length ? <LinkList clientId={clientId} rows={rows} /> : <p className="text-sm text-slate">No links sent yet.</p>}
    </div>
  );
}

/** Working links first, then the five newest others; everything older folds away so the page stays short. */
function LinkList({ clientId, rows }: { clientId: string; rows: Row[] }) {
  const open = rows.filter((r) => r.state === "open");
  const rest = rows.filter((r) => r.state !== "open");
  const recent = rest.slice(0, 5);
  const older = rest.slice(5);
  return (
    <div className="grid gap-2">
      {open.length ? <p className="text-xs font-bold uppercase tracking-[.1em] text-slate">Working now</p> : null}
      {open.length ? <ul className="grid gap-2">{open.map((r) => <LinkRow key={r.id} clientId={clientId} row={r} />)}</ul> : null}
      {recent.length ? <p className="mt-3 text-xs font-bold uppercase tracking-[.1em] text-slate">Recently finished, cancelled or expired</p> : null}
      {recent.length ? <ul className="grid gap-2">{recent.map((r) => <LinkRow key={r.id} clientId={clientId} row={r} />)}</ul> : null}
      {older.length ? (
        <details className="group mt-1">
          <summary className="btn btn-light btn-sm w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Show {older.length} older {older.length === 1 ? "link" : "links"}</span>
            <span className="hidden group-open:inline">Hide older links</span>
          </summary>
          <ul className="mt-2 grid gap-2">{older.map((r) => <LinkRow key={r.id} clientId={clientId} row={r} />)}</ul>
        </details>
      ) : null}
    </div>
  );
}

function Created({ clientId, link }: { clientId: string; link: NewLink }) {
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="grid gap-3 rounded-2xl p-5 ring-1 ring-[rgb(242_82_29/.35)]">
      <p className="font-semibold">Link ready{link.emailed ? ", and emailed" : ""}. It works until {link.expiresOn}.</p>
      <p className="text-sm text-slate">Copy it now: for safety it is not shown again. Creating a new link cancels this one.</p>
      <code className="block break-all rounded-xl bg-panel p-3 font-mono text-sm">{link.url}</code>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-light" onClick={async () => { try { await navigator.clipboard.writeText(link.url); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy link"}</button>
        {link.whatsappUrl ? (
          <a href={link.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-orange" onClick={() => { void whatsappOpenedAction(clientId, link.id); }}>Open in WhatsApp</a>
        ) : <span className="self-center text-sm text-slate">Add a WhatsApp or phone number to this contact to send it on WhatsApp.</span>}
      </div>
    </div>
  );
}

function LinkRow({ clientId, row }: { clientId: string; row: Row }) {
  const [pending, start] = useTransition();
  const s = STATE[row.state];
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel px-4 py-3">
      <div className="min-w-0">
        <p className="font-semibold"><span className="text-slate">{row.label}:</span> <span className="break-all">{row.target}</span></p>
        <p className="mt-0.5 text-xs text-slate">
          {row.contact ? `To ${row.contact} · ` : ""}Created {row.created} · {row.opened ? `Opened ${row.openCount === 1 ? "once" : `${row.openCount} times`}, last ${row.opened}` : "Not opened yet"}
          {row.emailed ? " · Emailed" : ""}{row.whatsapp ? " · WhatsApp opened" : ""} · {row.state === "open" ? `Works until ${row.expires}` : null}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <span className={`badge ${s.cls}`}>{s.text}</span>
        {row.state === "open" ? <button type="button" className="btn btn-sm btn-light" disabled={pending} onClick={() => start(async () => { await revokeLinkAction(clientId, row.id); })}>{pending ? "Cancelling" : "Cancel"}</button> : null}
      </div>
    </li>
  );
}
