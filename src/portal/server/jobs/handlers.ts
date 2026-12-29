import "server-only";
import { evaluateProjectStart, feedbackReminder } from "../projects/automation";
import { processQueuedEmail } from "../email/send";
import { renderDocumentVersion } from "../documents/service";
import { sendReminder } from "../meetings/service";
import { finalizeSignedPdf, remindSigners } from "../signatures/service";
import { verifyFile } from "../files/service";
import { activateTerm } from "../care/amc";
import { runDailyCare } from "../care/daily";
import { sendOnboardingSummary } from "../onboarding/summary";

/** Every job type and its handler. Handlers must be idempotent: a job can run more than once. */
export const handlers: Record<string, (payload: never) => Promise<void>> = {
  "email.send": async (p: { emailId: string }) => processQueuedEmail(p.emailId),
  "document.render": async (p: { versionId: string }) => renderDocumentVersion(p.versionId),
  "meeting.reminder": async (p: { meetingId: string; sequence: number }) => sendReminder(p.meetingId, p.sequence),
  "signature.finalize": async (p: { requestId: string }) => finalizeSignedPdf(p.requestId),
  "signature.remind": async (p: { requestId: string }) => remindSigners(p.requestId),
  "file.verify": async (p: { fileId: string }) => { await verifyFile(p.fileId); },
  "project.evaluate": async (p: { projectId: string }) => evaluateProjectStart(p.projectId),
  "project.feedback_reminder": async (p: { projectId: string }) => feedbackReminder(p.projectId),
  "care.activate": async (p: { termId: string }) => activateTerm(p.termId),
  "care.daily": async () => { await runDailyCare(); },
  "onboarding.summary": async (p: { formId: string; version: number }) => sendOnboardingSummary(p.formId, p.version),
};
