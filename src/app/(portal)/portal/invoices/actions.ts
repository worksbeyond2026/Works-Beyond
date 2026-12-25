"use server";
import { revalidatePath } from "next/cache";
import { requireClient } from "@/portal/server/auth/session";
import { confirmCheckout, noteCheckoutProblem, startOnlinePayment, submitManualPayment, type SettleResult } from "@/portal/server/payments/service";
import { limit } from "@/portal/server/rate-limit";
import { fail, str, type FormState } from "@/portal/server/forms/echo";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { kickJobs } from "@/portal/server/jobs/kick";

const slow = { ok: false as const, error: "Too many attempts. Please wait a minute and try again." };

export async function submitPaymentAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const me = await requireClient();
    if (!(await limit(`payment-submit:${me.userId}`, 6, 600))) return slow;
    const file = f.get("proof");
    const proof = file instanceof File && file.size > 0 ? { bytes: new Uint8Array(await file.arrayBuffer()), filename: file.name } : null;
    await submitManualPayment(me, id, { method: str(f, "method"), amount: str(f, "amount"), reference: str(f, "reference"), paidOn: str(f, "paidOn"), note: str(f, "note") }, proof);
    kickJobs();
    revalidatePath(`/portal/invoices/${id}`);
    return { ok: true, message: "Thank you. We will check our bank records and confirm it, usually within one working day. You will get a receipt by email." };
  } catch (e) {
    return fail(e, f);
  }
}

type Checkout = { keyId: string; orderId: string; amount: number; currency: string; description: string; prefill: { name: string; email: string }; checkoutUrl: string; mode: string };

export async function startOnlineAction(id: string, amount: string | null): Promise<ActionResult<Checkout>> {
  try {
    const me = await requireClient();
    if (!(await limit(`payment-start:${me.userId}`, 10, 600))) return slow;
    return { ok: true, data: await startOnlinePayment(me, id, { amount: amount ?? undefined }) };
  } catch (e) {
    return toActionError(e);
  }
}

export async function confirmOnlineAction(id: string, r: { orderId: string; paymentId: string; signature: string }): Promise<ActionResult<SettleResult>> {
  try {
    const me = await requireClient();
    if (!(await limit(`payment-confirm:${me.userId}`, 20, 600))) return slow;
    const result = await confirmCheckout(me, r);
    kickJobs();
    revalidatePath(`/portal/invoices/${id}`);
    return { ok: true, data: result };
  } catch (e) {
    return toActionError(e);
  }
}

export async function noteOnlineProblemAction(r: { orderId: string; kind: "failed" | "cancelled"; message?: string }) {
  try {
    const me = await requireClient();
    if (!(await limit(`payment-note:${me.userId}`, 30, 600))) return;
    await noteCheckoutProblem(me, r);
  } catch {
    /* best effort: this only records the attempt */
  }
}
