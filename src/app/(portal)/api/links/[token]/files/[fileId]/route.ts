import { AppError } from "@/portal/server/errors";
import { limitByIp } from "@/portal/server/rate-limit";
import { openLink } from "@/portal/server/links/service";
import { linkFileIds } from "@/portal/server/links/access";
import { fileForLink } from "@/portal/server/files/service";
import { fileResponse } from "@/portal/server/links/file-response";

export const runtime = "nodejs";

/**
 * A file that belongs to a link's record (the quotation PDF, the signed copy, an invoice, a deliverable).
 * The link is checked on every download, and the file must be one of that record's own files.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string; fileId: string }> }) {
  const { token, fileId } = await params;
  if (!(await limitByIp("link-file", 120, 600))) return new Response("Too many requests. Try again in a few minutes.", { status: 429 });
  try {
    const link = await openLink(token, { count: false });
    if (link.state !== "open" && link.state !== "done") return new Response("This link no longer works.", { status: 404 });
    if (!(await linkFileIds(link)).has(fileId.slice(0, 40))) return new Response("This file is not available.", { status: 404 });
    return fileResponse(await fileForLink(fileId, link.clientId, new URL(req.url).searchParams.get("inline") === "1"));
  } catch (e) {
    if (e instanceof AppError) return new Response("This link does not work.", { status: 404 });
    throw e;
  }
}
