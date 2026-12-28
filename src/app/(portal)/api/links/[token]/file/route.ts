import { AppError } from "@/portal/server/errors";
import { limitByIp } from "@/portal/server/rate-limit";
import { openLink } from "@/portal/server/links/service";
import { fileForLink } from "@/portal/server/files/service";
import { fileResponse } from "@/portal/server/links/file-response";

export const runtime = "nodejs";

/** A file opened through a client link. The link is checked on every download, and the file must still be that client's. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await limitByIp("link-file", 60, 600))) return new Response("Too many requests. Try again in a few minutes.", { status: 429 });
  try {
    const link = await openLink(token, { count: false });
    if (link.purpose !== "FILE" || link.state !== "open") return new Response("This link no longer works.", { status: 404 });
    return fileResponse(await fileForLink(link.targetId, link.clientId, new URL(req.url).searchParams.get("inline") === "1"));
  } catch (e) {
    if (e instanceof AppError) return new Response("This link does not work.", { status: 404 });
    throw e;
  }
}

