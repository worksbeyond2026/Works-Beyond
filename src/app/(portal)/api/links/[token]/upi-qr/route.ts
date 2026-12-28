import { AppError } from "@/portal/server/errors";
import { openLink } from "@/portal/server/links/service";
import { getUpiQr } from "@/portal/server/settings/service";

/** The owner's UPI QR code, for a client paying an invoice by link. Only while that invoice link works. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const link = await openLink(token, { count: false });
    if (link.purpose !== "INVOICE" || link.state !== "open") return new Response("Not found.", { status: 404 });
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found.", { status: 404 });
    throw e;
  }
  const f = await getUpiQr();
  if (!f) return new Response("Not found.", { status: 404 });
  return new Response(Buffer.from(f.bytes), { headers: { "content-type": f.contentType, "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "cross-origin-resource-policy": "same-origin" } });
}
