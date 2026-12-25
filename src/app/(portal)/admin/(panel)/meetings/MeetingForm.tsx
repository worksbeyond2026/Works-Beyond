"use client";
import { useActionState, useState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { meetingTimezones, meetingTypeLabel, meetingTypes } from "@/portal/server/meetings/time";

export type ClientOption = {
  id: string; companyName: string; reference: string;
  contacts: { id: string; name: string; email: string; isPrimary?: boolean }[];
  projects: { id: string; name: string; reference: string }[];
};
export type MeetingValues = {
  clientId: string; projectId: string; type: string; title: string; purpose: string; agenda: string; date: string; start: string; end: string;
  timezone: string; mode: string; meetingUrl: string; location: string; attendeeIds: string[]; version?: number;
};

export function MeetingForm({ action, clients, values, mode }: { action: (s: FormState, f: FormData) => Promise<FormState>; clients: ClientOption[]; values: MeetingValues; mode: "new" | "edit" }) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const v = (k: keyof MeetingValues) => { const x = echoed?.[k]; return typeof x === "string" ? x : (values[k] as string | undefined) ?? ""; };
  const attendees = (echoed?.attendeeIds as string[] | undefined) ?? (echoed ? [] : values.attendeeIds);
  const [clientId, setClientId] = useState(v("clientId"));
  const [meetingMode, setMode] = useState(v("mode") || "VIDEO");
  const client = clients.find((c) => c.id === clientId);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);

  return (
    <form action={formAction} className="card grid gap-6 p-6 md:p-8" noValidate>
      {mode === "edit" ? <input type="hidden" name="version" value={values.version} /> : null}
      <div className="grid gap-5 md:grid-cols-2">
        <Field name="clientId" label="Client" required error={err("clientId")}>
          {mode === "edit" ? (
            <><input type="hidden" name="clientId" value={clientId} /><p className="input flex items-center bg-panel">{client?.companyName}</p></>
          ) : (
            <select id="clientId" name="clientId" className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Choose a client</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName} · {c.reference}</option>)}
            </select>
          )}
        </Field>
        <Field name="projectId" label="Project" hint="Optional" error={err("projectId")}>
          <select id="projectId" name="projectId" className="input" defaultValue={v("projectId")} disabled={!client}>
            <option value="">No project</option>
            {client?.projects.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reference}</option>)}
          </select>
        </Field>
        <Field name="type" label="Meeting type" required error={err("type")}>
          <select id="type" name="type" className="input" defaultValue={v("type") || "DISCOVERY"}>
            {meetingTypes.map((t) => <option key={t} value={t}>{meetingTypeLabel[t]}</option>)}
          </select>
        </Field>
        <Field name="title" label="Title" required error={err("title")}>
          <input id="title" name="title" className="input" defaultValue={v("title")} placeholder="Discovery call" maxLength={160} />
        </Field>
      </div>

      <div className="grid gap-5 md:grid-cols-[1fr_9rem_9rem_14rem]">
        <Field name="date" label="Date" required error={err("date")}><input id="date" name="date" type="date" className="input" defaultValue={v("date")} /></Field>
        <Field name="start" label="Starts" required error={err("start")}><input id="start" name="start" type="time" className="input" defaultValue={v("start") || "11:00"} /></Field>
        <Field name="end" label="Ends" required error={err("end")}><input id="end" name="end" type="time" className="input" defaultValue={v("end") || "11:45"} /></Field>
        <Field name="timezone" label="Time zone" error={err("timezone")}>
          <select id="timezone" name="timezone" className="input" defaultValue={v("timezone") || "Asia/Kolkata"}>
            {meetingTimezones.map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
          </select>
        </Field>
      </div>

      <fieldset className="grid gap-4">
        <legend className="label">How you are meeting</legend>
        <div className="flex flex-wrap gap-2">
          {([["VIDEO", "Video call"], ["PHONE", "Phone call"], ["IN_PERSON", "In person"]] as const).map(([m, l]) => (
            <label key={m} className={`btn btn-sm cursor-pointer ${meetingMode === m ? "btn-dark" : "btn-light"}`}>
              <input type="radio" name="mode" value={m} checked={meetingMode === m} onChange={() => setMode(m)} className="sr-only" />{l}
            </label>
          ))}
        </div>
        {meetingMode === "VIDEO" ? (
          <Field name="meetingUrl" label="Video call link" required error={err("meetingUrl")} hint="Create the call in Google Meet, Zoom or Teams and paste the link. It goes in the calendar invitation.">
            <input id="meetingUrl" name="meetingUrl" type="url" inputMode="url" className="input" defaultValue={v("meetingUrl")} placeholder="https://meet.google.com/abc-defg-hij" />
          </Field>
        ) : (
          <Field name="location" label={meetingMode === "PHONE" ? "Phone number or note" : "Address"} required={meetingMode === "IN_PERSON"} error={err("location")}>
            <input id="location" name="location" className="input" defaultValue={v("location")} placeholder={meetingMode === "PHONE" ? "We will call you on your registered number" : "Office address"} maxLength={300} />
          </Field>
        )}
      </fieldset>

      <fieldset>
        <legend className="label">Attendees from the client</legend>
        {client ? (
          client.contacts.length ? (
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {client.contacts.map((c) => (
                <label key={c.id} className="flex items-start gap-3 rounded-2xl bg-panel p-3.5 text-sm">
                  <input type="checkbox" name="attendeeIds" value={c.id} defaultChecked={attendees.includes(c.id) || (mode === "new" && !echoed && !!c.isPrimary)} className="mt-0.5 h-4 w-4 accent-[#f2521d]" />
                  <span className="min-w-0"><span className="block font-semibold">{c.name}</span><span className="block truncate text-slate">{c.email}</span></span>
                </label>
              ))}
            </div>
          ) : <p className="hint">This client has no active contacts yet. Add one on the client page to send invitations.</p>
        ) : <p className="hint">Choose a client to pick who to invite.</p>}
        {err("attendeeIds") ? <p className="field-error">{err("attendeeIds")}</p> : <p className="hint">Each attendee gets an email with a calendar invitation. Changing the time sends an update to the same calendar event.</p>}
      </fieldset>

      <div className="grid gap-5 md:grid-cols-2">
        <Field name="purpose" label="Purpose" hint="Optional. Shown to the client." error={err("purpose")}><textarea id="purpose" name="purpose" className="input min-h-28" defaultValue={v("purpose")} maxLength={1000} /></Field>
        <Field name="agenda" label="Agenda" hint="Optional. One point per line." error={err("agenda")}><textarea id="agenda" name="agenda" className="input min-h-28" defaultValue={v("agenda")} maxLength={4000} /></Field>
      </div>

      <FormAlert state={state} />
      <div className="flex flex-wrap gap-3">
        <SubmitButton className="btn btn-orange" pendingText={mode === "new" ? "Scheduling" : "Saving"}>{mode === "new" ? "Schedule and send invitations" : "Save changes"}</SubmitButton>
      </div>
    </form>
  );
}
