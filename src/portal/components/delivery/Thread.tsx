import { formatBytes } from "@/portal/server/deliverables/types";
import { formatDate } from "@/portal/components/ui";

type Msg = { id: string; authorRole: string; authorName: string; body: string; createdAt: Date; via?: string | null; attachments: { file: { id: string; filename: string; sizeBytes: number } }[] };

export function Thread({ messages, viewer }: { messages: Msg[]; viewer: "ADMIN" | "CLIENT" }) {
  return (
    <ol className="mt-5 grid gap-3">
      {messages.map((m) => (
        <li key={m.id} className={`max-w-[46rem] rounded-2xl p-4 md:p-5 ${m.authorRole === viewer ? "justify-self-end bg-[#fff8f3]" : "bg-panel"}`}>
          <p className="text-xs font-semibold text-slate">{m.authorName} · {formatDate(m.createdAt, true)}{m.via === "WHATSAPP" ? " · recorded from WhatsApp" : ""}</p>
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[.95rem]">{m.body}</p>
          {m.attachments.length ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {m.attachments.map((a) => <li key={a.file.id}><a href={`/api/files/${a.file.id}`} download className="inline-flex max-w-full items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm ring-1 ring-line hover:ring-orange"><span className="truncate font-medium">{a.file.filename}</span><span className="shrink-0 text-xs text-slate">{formatBytes(a.file.sizeBytes)}</span></a></li>)}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
