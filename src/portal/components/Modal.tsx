"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A button that opens its content in a popup over the page (a native modal dialog: focus stays inside,
 * Escape and the close button or the backdrop close it). The content is rendered on the server.
 */
export function Modal({ label, title, intro, children, className = "btn btn-light btn-sm", id }: {
  label: string; title: string; intro?: string; children: ReactNode; className?: string; id: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // A click on the backdrop (the dialog element itself, outside its panel) closes it.
    const onClick = (e: MouseEvent) => { if (e.target === d) d.close(); };
    d.addEventListener("click", onClick);
    return () => d.removeEventListener("click", onClick);
  }, []);
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" aria-controls={id} onClick={() => ref.current?.showModal()}>{label}</button>
      <dialog ref={ref} id={id} className="modal" aria-labelledby={`${id}-title`}>
        <div className="modal-panel">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id={`${id}-title`} className="text-xl font-semibold">{title}</h2>
              {intro ? <p className="mt-1 text-sm text-slate">{intro}</p> : null}
            </div>
            <button type="button" className="modal-close" aria-label="Close" onClick={() => ref.current?.close()}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <div className="modal-body mt-5">{children}</div>
        </div>
      </dialog>
    </>
  );
}
