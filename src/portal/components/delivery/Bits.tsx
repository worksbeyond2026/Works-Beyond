import { formatBytes } from "@/portal/server/deliverables/types";
import { formatDate } from "@/portal/components/ui";

type F = { id: string; filename: string; sizeBytes: number; contentType: string };

/** Files with previews for images, video, audio and PDFs. Every link goes through the authorizing route. */
/** `base` is where files are served from: the signed in file route, or a client link's own. */
export function FileList({ files, previewUrl, base = "/api/files" }: { files: F[]; previewUrl?: string | null; base?: string }) {
  if (!files.length && !previewUrl) return null;
  return (
    <div className="mt-4 grid gap-3">
      {previewUrl ? <a href={previewUrl} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-line hover:ring-orange"><span className="min-w-0"><span className="block text-sm text-slate">Preview link</span><span className="block truncate font-semibold">{previewUrl.replace(/^https:\/\//, "")}</span></span><span className="shrink-0 text-sm font-semibold text-ember">Open</span></a> : null}
      {files.length ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {files.map((f) => {
            const kind = f.contentType.split("/")[0];
            const src = `${base}/${f.id}?inline=1`;
            return (
              <li key={f.id} className="overflow-hidden rounded-2xl bg-white ring-1 ring-line">
                {/* eslint-disable-next-line @next/next/no-img-element -- private files are served by the authorizing route, not the image optimizer */}
                {kind === "image" && f.contentType !== "image/vnd.adobe.photoshop" ? <img src={src} alt={f.filename} loading="lazy" className="aspect-[4/3] w-full bg-panel object-contain" />
                  : kind === "video" ? <video src={src} controls preload="metadata" className="aspect-video w-full bg-ink" />
                  : kind === "audio" ? <div className="p-3"><audio src={src} controls preload="none" className="w-full" /></div>
                  : null}
                <div className="flex items-center justify-between gap-3 p-3">
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{f.filename}</span><span className="text-xs text-slate">{formatBytes(f.sizeBytes)}</span></span>
                  <span className="flex shrink-0 gap-3 text-sm font-semibold">
                    {f.contentType === "application/pdf" ? <a href={src} target="_blank" rel="noopener" className="text-ember hover:underline">View</a> : null}
                    <a href={`${base}/${f.id}`} className="hover:text-ember" download>Download</a>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

const KIND: Record<string, string> = { approved: "Approved", changes: "Asked for changes", reject: "Did not accept", received: "Confirmed receipt" };

export function Conversation({ comments, viewer }: { comments: { id: string; authorRole: string; authorName: string; kind: string; body: string; createdAt: Date }[]; viewer: "ADMIN" | "CLIENT" }) {
  if (!comments.length) return <p className="mt-3 text-slate">No comments yet.</p>;
  return (
    <ol className="mt-5 grid gap-3">
      {comments.map((c) => {
        const mine = c.authorRole === viewer;
        return (
          <li key={c.id} className={`max-w-[44rem] rounded-2xl p-4 ${mine ? "justify-self-end bg-[#fff8f3]" : "bg-panel"}`}>
            <p className="text-xs font-semibold text-slate">{c.authorName}{KIND[c.kind] ? <span className="text-ember"> · {KIND[c.kind]}</span> : null} · {formatDate(c.createdAt, true)}</p>
            <p className="mt-1 whitespace-pre-wrap text-[.95rem]">{c.body}</p>
          </li>
        );
      })}
    </ol>
  );
}
