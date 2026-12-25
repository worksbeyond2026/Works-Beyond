import { handleRazorpayWebhook } from "@/portal/server/payments/service";
import { kickJobs } from "@/portal/server/jobs/kick";

export const maxDuration = 30;

/**
 * Razorpay webhooks. The body is read as raw bytes and verified (HMAC SHA-256 with the webhook
 * secret) before it is parsed; the event id header makes retries and replays harmless.
 */
export async function POST(request: Request) {
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > 256_000) return new Response("too large", { status: 413 });
  const r = await handleRazorpayWebhook(raw, request.headers.get("x-razorpay-signature"), request.headers.get("x-razorpay-event-id"));
  if (r.status === 200) kickJobs();
  return new Response(r.body, { status: r.status, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
}
