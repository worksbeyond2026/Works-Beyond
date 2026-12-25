import { getActor } from "@/portal/server/auth/session";
import { getPaymentProof } from "@/portal/server/payments/service";
import { AppError } from "@/portal/server/errors";

/** A payment proof the client uploaded: for the owner and that client only. Never rendered inline as HTML. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) return new Response("Please sign in.", { status: 401 });
  try {
    const f = await getPaymentProof(actor, id.slice(0, 40));
    const inline = f.contentType === "image/png" || f.contentType === "image/jpeg" || f.contentType === "application/pdf";
    return new Response(Buffer.from(f.bytes), { headers: { "content-type": inline ? f.contentType : "application/octet-stream", "content-disposition": `inline; filename="payment-proof-${id.slice(0, 12)}${f.contentType === "application/pdf" ? ".pdf" : f.contentType === "image/png" ? ".png" : ".jpg"}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cross-origin-resource-policy": "same-origin" } });
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found.", { status: 404 });
    throw e;
  }
}
