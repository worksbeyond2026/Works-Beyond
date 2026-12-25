import "server-only";
import { processQueuedEmail } from "../email/send";

/** Every job type and its handler. Handlers must be idempotent: a job can run more than once. */
export const handlers: Record<string, (payload: never) => Promise<void>> = {
  "email.send": async (p: { emailId: string }) => processQueuedEmail(p.emailId),
};
