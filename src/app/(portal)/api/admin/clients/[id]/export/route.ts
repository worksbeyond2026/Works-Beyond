import { getActor } from "@/portal/server/auth/session";
import { exportOneClient } from "@/portal/server/care/export";
import { limit } from "@/portal/server/rate-limit";
import { AppError } from "@/portal/server/errors";
import { XLSX_TYPE } from "@/portal/server/xlsx";

/** One client's full workbook: profile, contacts, projects, websites, services, AMC, renewals, billing. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor || actor.role !== "ADMIN") return new Response("Not found.", { status: 404 });
  if (!(await limit(`client-export:${actor.userId}`, 20, 3600))) return new Response("Too many exports. Try again later.", { status: 429 });
  const { id } = await params;
  try {
    const { reference, buf } = await exportOneClient(actor, id.slice(0, 40));
    return new Response(new Uint8Array(buf), { headers: { "content-type": XLSX_TYPE, "content-disposition": `attachment; filename="${reference}-client-${new Date().toISOString().slice(0, 10)}.xlsx"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  } catch (e) {
    if (e instanceof AppError) return new Response("Not found.", { status: 404 });
    throw e;
  }
}
