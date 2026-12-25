import { getActor } from "@/portal/server/auth/session";
import { getUpiQr } from "@/portal/server/settings/service";

/** The owner's UPI QR code, for signed in clients paying an invoice. */
export async function GET() {
  const actor = await getActor();
  if (!actor) return new Response("Please sign in.", { status: 401 });
  const f = await getUpiQr();
  if (!f) return new Response("Not found.", { status: 404 });
  return new Response(Buffer.from(f.bytes), { headers: { "content-type": f.contentType, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "cross-origin-resource-policy": "same-origin" } });
}
