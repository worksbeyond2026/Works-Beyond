import { getActor } from "@/portal/server/auth/session";
import { exportClients } from "@/portal/server/care/export";
import { limit } from "@/portal/server/rate-limit";
import { AppError } from "@/portal/server/errors";
import { XLSX_TYPE } from "@/portal/server/xlsx";

/** The bulk client workbook, filtered. Admin only, rate limited and logged. */
export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor || actor.role !== "ADMIN") return new Response("Not found.", { status: 404 });
  if (!(await limit(`clients-export:${actor.userId}`, 10, 3600))) return new Response("Too many exports. Try again later.", { status: 429 });
  const q = new URL(req.url).searchParams;
  try {
    const { buf, filter } = await exportClients(actor, { filter: q.get("filter") ?? "all", ids: q.getAll("ids").slice(0, 500), from: q.get("from") || undefined, to: q.get("to") || undefined });
    return new Response(new Uint8Array(buf), { headers: { "content-type": XLSX_TYPE, "content-disposition": `attachment; filename="works-beyond-clients-${filter}-${new Date().toISOString().slice(0, 10)}.xlsx"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  } catch (e) {
    if (e instanceof AppError) return new Response(e.message, { status: 400 });
    throw e;
  }
}
