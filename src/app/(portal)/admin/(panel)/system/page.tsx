import type { Metadata } from "next";
import { requireAdmin } from "@/portal/server/auth/session";
import { systemOverview } from "@/portal/server/system/service";
import { PageHead, StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton } from "@/portal/components/delivery/Forms";
import { dismissJobAction, resendEmailAction, retryJobAction } from "./actions";

export const metadata: Metadata = { title: "System" };

const DONE: Record<string, string> = { retried: "Queued again. It runs within a minute.", dismissed: "Dismissed. It stays in the record.", resent: "Queued to send again." };
const JOB_LABEL: Record<string, string> = { "email.send": "Send email", "document.render": "Create PDF", "meeting.reminder": "Meeting reminder", "signature.finalize": "Finish signed PDF", "signature.remind": "Signature reminder", "file.verify": "Check uploaded file" };

export default async function SystemPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const [s, sp] = await Promise.all([systemOverview(admin), searchParams]);
  const c = s.config;
  const checks: [string, string, boolean | null][] = [
    ["Environment", c.environment, true],
    ["Database", `Connected, ${s.dbMs} ms`, true],
    ["Email", c.mail, c.mailOk],
    ["Owner alert emails", c.adminAlerts ? "On" : "Not set (ADMIN_NOTIFICATION_EMAIL)", c.adminAlerts],
    ["File storage", c.storage, c.storageOk],
    ["Razorpay", c.razorpay, c.razorpay === "Off" ? null : c.razorpay.startsWith("Test") || c.razorpay.startsWith("Live (")],
    ["Razorpay webhook secret", c.razorpayWebhook === null ? "Not needed while Razorpay is off" : c.razorpayWebhook ? "Set" : "Missing", c.razorpayWebhook],
    ["Scheduled tick", c.cron ? "CRON_SECRET set" : "CRON_SECRET missing: reminders and retries wait for page visits", c.cron],
  ];
  const lagMin = s.lagMinutes;
  return (
    <>
      <PageHead eyebrow="Operations" title="System" intro="Configuration, background work and anything that failed. Values of keys and secrets are never shown." />
      {sp.done && DONE[sp.done] ? <p role="status" className="alert alert-success mb-6">{DONE[sp.done]}</p> : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6 md:p-8" aria-labelledby="cfg">
          <h2 id="cfg" className="text-xl font-semibold">Configuration</h2>
          <dl className="mt-4 divide-y divide-line">
            {checks.map(([k, v, ok]) => (
              <div key={k} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="font-medium">{k}</dt>
                <dd className="flex items-center gap-2 text-sm text-slate"><span aria-hidden className={`h-2 w-2 rounded-full ${ok === null ? "bg-mist" : ok ? "bg-[#1f9d55]" : "bg-danger"}`} />{v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="card p-6 md:p-8" aria-labelledby="jobs">
          <h2 id="jobs" className="text-xl font-semibold">Background work</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {(["PENDING", "RUNNING", "FAILED", "DEAD"] as const).map((k) => <div key={k} className="rounded-2xl bg-panel p-4"><dt className="text-sm text-slate">{k === "DEAD" ? "Stopped" : k === "FAILED" ? "Retrying" : k === "PENDING" ? "Waiting" : "Running"}</dt><dd className="mt-1 text-2xl font-semibold">{s.jobs[k] ?? 0}</dd></div>)}
          </dl>
          <p className="mt-4 text-sm text-slate">{s.oldestDue ? (lagMin > 5 ? `The oldest due job has waited ${lagMin} minutes. Check that the scheduled tick is running.` : "The queue is keeping up.") : "Nothing is waiting."}{s.lastSuccess ? ` Last job finished ${formatDate(s.lastSuccess, true)}.` : ""}</p>
        </section>
      </div>

      <section className="card mt-6 p-6 md:p-8" aria-labelledby="dead">
        <h2 id="dead" className="text-xl font-semibold">Jobs that failed</h2>
        <p className="mt-1 text-sm text-slate">Retrying jobs try again on their own with growing gaps. Stopped jobs gave up after every attempt; fix the cause, then retry, or dismiss one that no longer matters.</p>
        {s.dead.length ? (
          <ul className="mt-4 divide-y divide-line">
            {s.dead.map((j) => (
              <li key={j.id} className="grid gap-3 py-4 md:grid-cols-[1fr_auto] md:items-center">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">{JOB_LABEL[j.type] ?? j.type}<StatusBadge status={j.status === "DEAD" ? "FAILED" : "SENDING"} label={j.status === "DEAD" ? "Stopped" : "Retrying"} /></span>
                  <span className="block break-words text-sm text-slate">{j.lastError ?? "No error recorded"}</span>
                  <span className="block text-xs text-slate">Attempt {j.attempts} of {j.maxAttempts} · {j.status === "DEAD" ? `stopped ${formatDate(j.updatedAt, true)}` : `next try ${formatDate(j.runAt, true)}`}</span>
                </span>
                <span className="flex gap-2"><OpButton action={retryJobAction.bind(null, j.id)} label="Retry now" tone="btn-dark" pendingText="Queuing" />{j.status === "DEAD" ? <OpButton action={dismissJobAction.bind(null, j.id)} label="Dismiss" confirmText="Dismiss this job? It will not run again." pendingText="Dismissing" /> : null}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 text-slate">No failed jobs.</p>}
      </section>

      <section className="card mt-6 p-6 md:p-8" aria-labelledby="mail">
        <h2 id="mail" className="text-xl font-semibold">Emails that did not go out</h2>
        {s.stuck.length ? (
          <div className="mt-4 rounded-2xl bg-[#fff6f2] p-4">
            <p className="font-semibold">Outcome unknown</p>
            <p className="text-sm text-slate">These were handed to the email provider but no answer came back, so they may or may not have arrived. Sending again could deliver a second copy.</p>
            <ul className="mt-3 divide-y divide-line">
              {s.stuck.map((m) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="min-w-0"><span className="block font-medium">{m.subject}</span><span className="text-sm text-slate">{m.toEmail} · {formatDate(m.updatedAt, true)}</span></span><OpButton action={resendEmailAction.bind(null, m.id)} label="Send again" confirmText="The recipient may get this email twice. Send again?" pendingText="Queuing" /></li>)}
            </ul>
          </div>
        ) : null}
        {s.emails.length ? (
          <ul className="mt-4 divide-y divide-line">
            {s.emails.map((m) => <li key={m.id} className="grid gap-3 py-4 md:grid-cols-[1fr_auto] md:items-center"><span className="min-w-0"><span className="block font-semibold">{m.subject}</span><span className="block text-sm text-slate">{m.toEmail} · {m.status === "BOUNCED" ? "bounced" : `failed after ${m.attempts} ${m.attempts === 1 ? "try" : "tries"}`} · {formatDate(m.updatedAt, true)}</span>{m.lastError ? <span className="block break-words text-xs text-slate">{m.lastError}</span> : null}</span><OpButton action={resendEmailAction.bind(null, m.id)} label="Send again" tone="btn-dark" pendingText="Queuing" /></li>)}
          </ul>
        ) : !s.stuck.length ? <p className="mt-4 text-slate">Every email was accepted by the provider.</p> : null}
      </section>
    </>
  );
}
