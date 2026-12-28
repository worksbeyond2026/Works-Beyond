"use client";
import { useActionState, useState, useTransition } from "react";
import { createLinkAction, revokeLinkAction, whatsappOpenedAction, type NewLink } from "./link-actions";
import { SubmitButton } from "@/portal/components/forms";
import type { ActionResult } from "@/portal/server/errors";

type Row = { id: string; label: string; target: string; state: "open" | "done" | "expired" | "cancelled"; contact: string | null; created: string; expires: string; opened: string | null; openCount: number; emailed: boolean; whatsapp: boolean };
type Option = { id: string; name: string };

const STATE: Record<Row["state"], { text: string; cls: string }> = {
  open: { text: "Active", cls: "bg-[#eef7f1] text-[#1f7a46]" },
  done: { text: "Done", cls: "bg-[#eef3fb] text-[#2856a3]" },
  expired: { text: "Expired", cls: "bg-panel text-slate" },
  cancelled: { text: "Cancelled", cls: "bg-panel text-slate" },
};

export function LinksSection({ clientId, contacts, files, rows }: { clientId: string; contacts: (Option & { reachable: boolean })[]; files: Option[]; rows: Row[] }) {
  const [state, action] = useActionState<ActionResult<NewLink> | null, FormData>(createLinkAction, null);
  const created = state?.ok ? state.data : null;
  return (
    <div className="grid gap-6">
      {files.length ? (
        <form action={action} className="grid gap-4 rounded-2xl bg-panel p-5">
          <input type="hidden" name="clientId" value={clientId} />
          <input type="hidden" name="purpose" value="FILE" />
          <p className="font-semibold">Share a file by link</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label htmlFor="ln-file" className="label">File</label><select id="ln-file" name="targetId" required className="input">{files.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>
            <div><label htmlFor="ln-contact" className="label">Send to</label><select id="ln-contact" name="contactId" className="input"><option value="">Nobody yet (copy the link)</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label htmlFor="ln-days" className="label">Works for</label><select id="ln-days" name="days" defaultValue="30" className="input"><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></select></div>
            <label className="flex items-center gap-3 self-end pb-3 text-sm font-medium"><input type="checkbox" name="email" className="h-4 w-4 accent-[var(--color-orange)]" /> Also email it to them</label>
          </div>
          {state && !state.ok ? <p role="alert" className="alert alert-error">{state.error}</p> : null}
          <SubmitButton pendingText="Creating">Create link</SubmitButton>
        </form>
      ) : <p className="text-sm text-slate">No files for this client yet. Files added to this client can be shared here by link.</p>}

      {created ? <Created clientId={clientId} link={created} /> : null}

      {rows.length ? (
        <ul className="grid gap-2">
          {rows.map((r) => <LinkRow key={r.id} clientId={clientId} row={r} />)}
        </ul>
      ) : <p className="text-sm text-slate">No links sent yet.</p>}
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
