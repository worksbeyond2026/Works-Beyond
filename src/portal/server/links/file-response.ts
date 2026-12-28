import "server-only";
import type { fileForLink } from "../files/service";

/** The same safe headers for every file sent through a link: never cached, never shown to other sites, scripts off. */
export function fileResponse(f: Awaited<ReturnType<typeof fileForLink>>) {
  if (f.kind === "redirect") return new Response(null, { status: 302, headers: { location: f.url, "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
  const safe = f.filename.replace(/["\\\r\n]/g, "_");
  return new Response(Buffer.from(f.bytes), {
    headers: {
      "content-type": f.contentType, "content-length": String(f.bytes.byteLength),
      "content-disposition": `${f.inline ? "inline" : "attachment"}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
      "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox", "cross-origin-resource-policy": "same-origin",
    },
  });
}
