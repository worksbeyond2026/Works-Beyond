"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { completeUploadAction, requestUploadAction } from "@/app/(portal)/upload-actions";
import { formatBytes } from "@/portal/server/deliverables/types";

type Item = { key: string; name: string; size: number; progress: number; state: "uploading" | "checking" | "ready" | "rejected" | "failed"; message?: string; fileId?: string };

/**
 * Uploads straight to storage with a short lived link from the server, then asks the server to check
 * the file. `mode="refresh"` reloads the page after each file (deliverable drafts); `mode="attach"`
 * collects the checked files as hidden `fileIds` inputs for the surrounding form (support messages).
 */
type RequestUpload = typeof requestUploadAction;
type CompleteUpload = typeof completeUploadAction;

/** `request` and `complete` default to the signed in user's upload actions; a client link passes its own. */
export function FileUploader({ purpose, targetId, maxMb, mode = "refresh", label = "Add files", accept, request = requestUploadAction, complete = completeUploadAction }: { purpose: "deliverable" | "support" | "onboarding" | "care"; targetId?: string; maxMb: number; mode?: "refresh" | "attach"; label?: string; accept?: string; request?: RequestUpload; complete?: CompleteUpload }) {
  const [items, setItems] = useState<Item[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const put = (url: string, file: File, key: string) => new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) patch(key, { progress: Math.round((e.loaded / e.total) * 100) }); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(true);
      let message = "The upload failed. Try again.";
      try { message = (JSON.parse(xhr.responseText) as { error?: string }).error ?? message; } catch { /* storage errors are XML */ }
      patch(key, { state: "failed", message });
      resolve(false);
    };
    xhr.onerror = () => { patch(key, { state: "failed", message: "The connection dropped. Try again." }); resolve(false); };
    xhr.send(file);
  });

  async function upload(file: File) {
    const key = `${file.name}:${file.size}:${Math.random()}`;
    setItems((xs) => [...xs, { key, name: file.name, size: file.size, progress: 0, state: "uploading" }]);
    if (file.size > maxMb * 1024 * 1024) return patch(key, { state: "failed", message: `Files can be up to ${maxMb} MB here.` });
    const r = await request({ purpose, targetId, filename: file.name, size: file.size });
    if (!r.ok || !r.data) return patch(key, { state: "failed", message: r.ok ? "The upload could not start." : r.error });
    const { fileId } = r.data;
    patch(key, { fileId });
    if (!(await put(r.data.url, file, key))) return;
    patch(key, { state: "checking", progress: 100 });
    for (let i = 0; i < 120; i++) {
      const s = await complete(fileId);
      if (!s.ok || !s.data) return patch(key, { state: "failed", message: s.ok ? "Could not check the file." : s.error });
      if (s.data.status === "READY") { patch(key, { state: "ready" }); if (mode === "refresh") router.refresh(); return; }
      if (s.data.status === "REJECTED") return patch(key, { state: "rejected", message: s.data.reason ?? "This file was not accepted." });
      await new Promise((res) => setTimeout(res, Math.min(1000 + i * 500, 5000)));
    }
    patch(key, { state: "checking", message: "Still being checked. It will appear when ready." });
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-light btn-sm" onClick={() => input.current?.click()}>{label}</button>
        <span className="hint !mt-0">Up to {maxMb} MB each. Every file is checked before anyone else can open it.</span>
        <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-label={label} accept={accept} onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; for (const f of fs) void upload(f); }} />
      </div>
      {items.length ? (
        <ul className="grid gap-2" aria-live="polite">
          {items.map((x) => (
            <li key={x.key} className="rounded-2xl bg-panel p-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{x.name}</span>
                <span className={`shrink-0 text-xs font-semibold ${x.state === "ready" ? "text-success" : x.state === "rejected" || x.state === "failed" ? "text-danger" : "text-slate"}`}>
                  {x.state === "uploading" ? `${x.progress}%` : x.state === "checking" ? "Checking" : x.state === "ready" ? "Ready" : x.state === "rejected" ? "Not accepted" : "Failed"}
                </span>
              </div>
              {x.state === "uploading" ? <progress className="upload-bar mt-2" max={100} value={x.progress} aria-label={`Uploading ${x.name}`} /> : null}
              <p className="mt-1 text-xs text-slate">{formatBytes(x.size)}{x.message ? ` · ${x.message}` : ""}</p>
              {mode === "attach" && x.state === "ready" && x.fileId ? <input type="hidden" name="fileIds" value={x.fileId} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
