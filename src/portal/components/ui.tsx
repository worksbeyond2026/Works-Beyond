/* eslint-disable @next/next/no-img-element -- brand SVGs are vector */
import Link from "next/link";
import type { ReactNode } from "react";

export function Logo({ tone = "dark", className = "h-9 w-auto" }: { tone?: "dark" | "light"; className?: string }) {
  return <img src={tone === "dark" ? "/portal-assets/brand/logo-primary-dark.svg" : "/portal-assets/brand/logo-primary-light.svg"} alt="Works Beyond" width={1905} height={520} className={className} />;
}

const STATUS_STYLE: Record<string, string> = {
  NEW: "bg-[#eef0ff] text-[#3b45b8]",
  ONBOARDING: "bg-[#fff3e6] text-[#a4520a]",
  ACTIVE: "bg-[#e9f6ef] text-[#1f7a4d]",
  INACTIVE: "bg-[#f1f1f3] text-[#606067]",
  ARCHIVED: "bg-[#f1f1f3] text-[#7b7b82]",
  INVITED: "bg-[#fff3e6] text-[#a4520a]",
  DISABLED: "bg-[#fdeceb] text-[#b42318]",
  QUEUED: "bg-[#f1f1f3] text-[#606067]",
  SENDING: "bg-[#eef0ff] text-[#3b45b8]",
  SENT: "bg-[#e9f6ef] text-[#1f7a4d]",
  DELIVERED: "bg-[#e9f6ef] text-[#1f7a4d]",
  BOUNCED: "bg-[#fdeceb] text-[#b42318]",
  FAILED: "bg-[#fdeceb] text-[#b42318]",
  DRAFT: "bg-[#f1f1f3] text-[#606067]",
  PLANNING: "bg-[#eef0ff] text-[#3b45b8]",
  IN_PROGRESS: "bg-[#fff1ea] text-[#c4380c]",
  IN_REVIEW: "bg-[#f3ecff] text-[#6b3fb8]",
  ON_HOLD: "bg-[#fff8e1] text-[#8a6100]",
  COMPLETED: "bg-[#e9f6ef] text-[#1f7a4d]",
  CANCELLED: "bg-[#f1f1f3] text-[#7b7b82]",
  PENDING: "bg-[#f1f1f3] text-[#606067]",
  DONE: "bg-[#e9f6ef] text-[#1f7a4d]",
  SCHEDULED: "bg-[#eef0ff] text-[#3b45b8]",
  ISSUED: "bg-[#e9f6ef] text-[#1f7a4d]",
  RENDERING: "bg-[#eef0ff] text-[#3b45b8]",
  READY: "bg-[#e9f6ef] text-[#1f7a4d]",
  VIEWED: "bg-[#fff3e6] text-[#a4520a]",
  ACCEPTED: "bg-[#e9f6ef] text-[#1f7a4d]",
  REJECTED: "bg-[#fdecec] text-[#b42318]",
  EXPIRED: "bg-[#f1f1f3] text-[#606067]",
  WITHDRAWN: "bg-[#f1f1f3] text-[#606067]",
};

export const statusLabel = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <span className={`badge ${STATUS_STYLE[status] ?? "bg-[#f1f1f3] text-[#606067]"}`}>{label ?? statusLabel(status)}</span>;
}

export function PageHead({ title, intro, actions }: { /** Kept for older call sites; the section name is the sidebar's highlighted link. */ eyebrow?: string; title: string; intro?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0">
        <h1 className="text-[clamp(1.5rem,2.1vw,1.9rem)] font-semibold leading-[1.12] tracking-[-0.03em]">{title}</h1>
        {intro ? <p className="mt-1 max-w-[68ch] text-[.93rem] leading-relaxed text-slate">{intro}</p> : null}
      </div>
      {actions ? <div className="flex flex-none flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid place-items-center px-6 py-12 text-center">
      <span aria-hidden className="relative mb-6 grid h-20 w-20 place-items-center rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.1),transparent)]">
        <span className="absolute inset-2 rounded-full border border-dashed border-line-2" />
        <span className="grid h-10 w-10 place-items-center rounded-full bg-white shadow-[0_0_0_1px_rgb(13_13_15/.08),0_6px_16px_-6px_rgb(13_13_15/.25)]">
          <span className="h-2.5 w-2.5 rounded-full bg-orange shadow-[0_0_14px_rgb(242_82_29/.8)]" />
        </span>
      </span>
      <h2 className="text-lg font-semibold tracking-[-0.02em]">{title}</h2>
      <p className="mt-2 max-w-[46ch] text-[.95rem] leading-relaxed text-slate">{body}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function Stat({ label, value, note, href, dark }: { label: string; value: ReactNode; note?: string; href?: string; dark?: boolean }) {
  const inner = (
    <>
      <span className="flex items-center justify-between gap-3">
        <span className={`text-[.72rem] font-bold uppercase tracking-[.1em] ${dark ? "text-mist" : "text-slate"}`}>{label}</span>
        {href ? <span aria-hidden className={`grid h-7 w-7 place-items-center rounded-full transition-colors ${dark ? "bg-white/[.08] text-white group-hover:bg-orange" : "bg-panel text-ink group-hover:bg-ink group-hover:text-white"}`}><svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg></span> : null}
      </span>
      <span className="mt-3 block text-[1.6rem] sm:text-[2.05rem] font-semibold leading-none tracking-[-0.04em] tabular-nums">{value}</span>
      {note ? <span className={`mt-2 block text-[.85rem] ${dark ? "text-mist" : "text-slate"}`}>{note}</span> : null}
    </>
  );
  const cls = `group ${dark ? "card-dark" : "card"} block p-4 sm:p-5 transition-[transform,box-shadow] duration-300 ${href ? "hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]" : ""}`;
  return href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

/** Milestone progress. `null` means no milestones yet: shown as such, never as a made up number. */
export function ProgressBar({ value, dark, label = "Milestones done" }: { value: number | null; dark?: boolean; label?: string }) {
  if (value === null) return <span className={`text-sm ${dark ? "text-mist" : "text-slate"}`}>No milestones yet</span>;
  return (
    <span className="flex items-center gap-3" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      {/* SVG width attribute, not an inline style: the Content-Security-Policy blocks style attributes. */}
      <svg className="h-2 w-0 min-w-0 flex-1 overflow-hidden rounded-full" aria-hidden preserveAspectRatio="none">
        <rect width="100%" height="100%" rx="4" className={dark ? "fill-white/10" : "fill-panel"} />
        {value > 0 ? <rect width={`${value}%`} height="100%" rx="4" className="fill-orange" /> : null}
      </svg>
      <span className="w-10 text-right text-sm font-semibold tabular-nums">{value}%</span>
    </span>
  );
}

export const formatDate = (d: Date | string, withTime = false) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", ...(withTime ? { timeStyle: "short" } : {}) }).format(new Date(d));

/** A readable label for any audit action: the written label when there is one, else the action's own words ("client.link.created" becomes "Client link created"). */
export function actionLabel(action: string) {
  if (ACTION_LABEL[action]) return ACTION_LABEL[action];
  const words = action.replace(/[._-]+/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Human labels for audit actions shown in timelines. */
export const ACTION_LABEL: Record<string, string> = {
  "client.created": "Client registered",
  "client.updated": "Details updated",
  "client.status.changed": "Status changed",
  "client.invitation.sent": "Portal invitation sent",
  "client.invitation.accepted": "Portal activated",
  "project.feedback.recorded": "Client feedback recorded",
  "project.feedback.updated": "Client feedback updated",
  "client.contact.added": "Contact added",
  "client.contact.enabled": "Contact access turned on",
  "client.contact.disabled": "Contact access turned off",
  "project.created": "Project created",
  "project.updated": "Project details updated",
  "project.status.changed": "Project status changed",
  "project.milestone.added": "Milestone added",
  "project.milestone.status": "Milestone updated",
  "project.milestone.removed": "Milestone removed",
  "project.update.posted": "Update posted",
  "meeting.scheduled": "Meeting scheduled",
  "meeting.rescheduled": "Meeting rescheduled",
  "meeting.updated": "Meeting details updated",
  "meeting.cancelled": "Meeting cancelled",
  "meeting.completed": "Meeting notes recorded",
  "meeting.notes.updated": "Meeting notes corrected",
  "meeting.action.done": "Action completed",
  "meeting.action.reopened": "Action reopened",
  "document.created": "Document created",
  "document.version.created": "New version saved",
  "document.shared": "Shared with the client",
  "document.archived": "Archived",
  "document.downloaded": "PDF downloaded",
  "offer.created": "Draft created",
  "offer.draft.saved": "Draft saved",
  "offer.sent": "Sent to the client",
  "offer.viewed": "Viewed by the client",
  "offer.accepted": "Accepted by the client",
  "offer.rejected": "Declined by the client",
  "offer.feedback": "Client asked for changes",
  "offer.reply": "Reply posted",
  "offer.withdrawn": "Withdrawn",
  "offer.duplicated": "Created as a copy",
  "offer.converted": "Added to a project",
  "offer.template.saved": "Saved as a template",
  "settings.updated": "Settings updated",
  "signature.requested": "Sent for signature",
  "signature.viewed": "Opened by a signer",
  "signature.code.sent": "Signing code emailed",
  "signature.signed": "Signed",
  "signature.declined": "Declined to sign",
  "signature.cancelled": "Request cancelled",
  "signature.completed": "All signatures collected",
  "signature.pdf.ready": "Signed PDF ready",
  "signature.downloaded": "Signed PDF downloaded",
  "document.signature.requested": "Sent for signature",
  "invoice.created": "Draft created",
  "invoice.draft.saved": "Draft saved",
  "invoice.draft.deleted": "Draft deleted",
  "invoice.issued": "Issued and emailed",
  "invoice.cancelled": "Cancelled",
  "invoice.credited": "Credit note issued",
  "invoice.repeated": "Next month drafted",
  "invoice.settings.updated": "Payment options changed",
  "file.rejected": "Upload refused",
  "deliverable.created": "Deliverable created",
  "deliverable.updated": "Deliverable edited",
  "deliverable.submitted": "Sent for review",
  "deliverable.version.started": "New version started",
  "deliverable.approved": "Deliverable approved",
  "deliverable.changes.requested": "Changes requested",
  "deliverable.rejected": "Deliverable not accepted",
  "deliverable.delivered": "Final files delivered",
  "deliverable.received": "Final files received",
  "deliverable.deleted": "Deliverable deleted",
  "change.created": "Change request drafted",
  "change.sent": "Change request sent",
  "change.withdrawn": "Change request withdrawn",
  "change.accepted": "Change approved",
  "change.declined": "Change declined",
  "change.invoiced": "Change invoiced",
  "change.deleted": "Change request deleted",
  "support.opened": "Support request opened",
  "support.replied": "Support reply sent",
  "support.status": "Support status changed",
  "retainer.created": "Retainer created",
  "retainer.updated": "Retainer edited",
  "retainer.activate": "Retainer started",
  "retainer.pause": "Retainer paused",
  "retainer.resume": "Retainer resumed",
  "retainer.cancel": "Retainer cancelled",
  "retainer.delete": "Retainer deleted",
  "retainer.renewed": "Retainer renewed",
  "retainer.usage": "Retainer work recorded",
  "retainer.billed": "Retainer invoice drafted",
  "retainer.expired": "Retainer ended",
  "onboarding.submitted": "Onboarding form sent in",
  "onboarding.completed": "Onboarding completed",
  "onboarding.reviewed": "Onboarding form verified",
  "client.profile_filled": "Profile filled from onboarding",
  "onboarding.reopened": "More onboarding detail requested",
  "onboarding.requested": "Onboarding form requested",
  "project.started": "Project started automatically",
  "project.completed": "Project completed",
  "project.feedback": "Feedback received",
  "system.job_retried": "Background job retried",
  "system.job_dismissed": "Background job dismissed",
  "system.email_resent": "Email sent again",
  "system.activity_exported": "Activity log exported",
  "client.exported": "Client workbook exported",
  "care.clients_exported": "Client workbook exported",
  "care.asset_created": "Website or asset added", "care.asset_updated": "Website details updated", "care.asset_archived": "Website archived", "care.asset_restored": "Website restored", "care.check_run": "Website checked",
  "care.service_created": "Domain or service added", "care.service_updated": "Domain or service updated",
  "care.renewal_amount": "Renewal amount set", "care.renewal_invoiced": "Renewal invoice drafted", "care.renewal_confirmed": "Renewal confirmed", "care.renewal_cancelled": "Renewal closed, not renewing", "care.renewal_lapsed": "Renewal lapsed",
  "care.amc_created": "AMC created", "care.amc_offered": "AMC sent to client", "care.amc_version": "New AMC terms", "care.amc_accepted": "AMC terms accepted", "care.amc_cancelled": "AMC cancelled",
  "care.term_activated": "AMC year started", "care.term_ended": "AMC year ended", "care.allowance_adjusted": "Update allowance corrected",
  "care.request_submitted": "Update request sent", "care.request_reply": "Client replied on request", "care.request_cancelled": "Update request cancelled", "care.request_classified": "Update request classified", "care.request_reconsidered": "Request decision reopened",
  "care.request_review": "Request under review", "care.request_ask": "More information asked", "care.request_start": "Work started on request", "care.request_ready": "Request sent for review", "care.request_completed": "Update request completed", "care.request_reject": "Update request declined", "care.request_confirmed": "Client approved the update", "care.request_changes": "Client asked for changes",
  "care.activity_recorded": "Maintenance recorded", "care.activity_withdrawn": "Maintenance entry withdrawn",
  "care.report_created": "Care report drafted", "care.report_published": "Care report published",
  "care.email_sent": "Care email sent", "care.whatsapp_opened": "WhatsApp chat opened", "care.whatsapp_confirmed": "WhatsApp message confirmed sent",
  "care.settings_updated": "Care settings changed", "care.template_updated": "Message template changed", "care.plan_created": "AMC plan created", "care.plan_updated": "AMC plan updated",
  "payment.submitted": "Client reported a payment",
  "payment.confirmed": "Payment confirmed, receipt issued",
  "payment.rejected": "Reported payment rejected",
  "payment.refunded": "Refund recorded",
  "payment.order.created": "Online payment started",
  "payment.signature.invalid": "Online payment check failed",
  "payment.proof.viewed": "Payment proof viewed",
  "refund.created": "Refund started",
  "refund.failed": "Refund failed",
  "settings.payments.updated": "Payment settings updated",
  "client.payment-options.updated": "Payment options changed",
};
