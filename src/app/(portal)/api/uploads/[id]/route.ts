import { getActor } from "@/portal/server/auth/session";
import { receiveDbUpload } from "@/portal/server/files/service";
import { AppError } from "@/portal/server/errors";
import { env } from "@/portal/server/env";

export const runtime = "nodejs";

/** Database storage only: the browser PUTs the bytes here with a short lived signed link. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const origin = req.headers.get("origin");
  if (origin && origin !== env.PORTAL_URL) return Response.json({ error: "Wrong origin." }, { status: 403 });
  const url = new URL(req.url);
  try {
    const r = await receiveDbUpload(await getActor(), id.slice(0, 40), { exp: url.searchParams.get("exp"), sig: url.searchParams.get("sig") }, req.body);
    return Response.json(r, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: e.code === "UNAUTHENTICATED" ? 401 : e.code === "FORBIDDEN" ? 403 : e.code === "NOT_FOUND" ? 404 : 400 });
    throw e;
  }
}
