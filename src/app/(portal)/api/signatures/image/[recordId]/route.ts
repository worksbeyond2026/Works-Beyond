import { getActor } from "@/portal/server/auth/session";
import { getSignatureImage } from "@/portal/server/signatures/service";
import { AppError } from "@/portal/server/errors";

/** An uploaded signature image, for the evidence view. Never cached, never embeddable elsewhere. */
export async function GET(_req: Request, { params }: { params: Promise<{ recordId: string }> }) {
  const { recordId } = await params;
  const actor = await getActor();
  if (!actor) return new Response("Please sign in.", { status: 401 });
  try {
    const f = await getSignatureImage(actor, recordId.slice(0, 40));
    return new Response(Buffer.from(f.bytes), { headers: { "content-type": "image/png", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "cross-origin-resource-policy": "same-origin" } });
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found.", { status: 404 });
    throw e;
  }
}
