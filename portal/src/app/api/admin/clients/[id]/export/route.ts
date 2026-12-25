import { getActor } from "@/server/auth/session";
import { exportClient } from "@/server/clients/export";
import { limit } from "@/server/rate-limit";
import { AppError } from "@/server/errors";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor || actor.role !== "ADMIN") return new Response("Not found.", { status: 404 });
  if (!(await limit(`client-export:${actor.userId}`, 20, 3600))) return new Response("Too many exports. Try again later.", { status: 429 });
  const { id } = await params;
  try {
    const { reference, json } = await exportClient(actor, id.slice(0, 40));
    return new Response(json, { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${reference}-data.json"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found.", { status: 404 });
    throw e;
  }
}
