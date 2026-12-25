"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import SignaturePad, { type PointGroup } from "signature_pad";
import { Field, Spinner } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { DRAW_BOX, TYPED_NAME, UPLOAD_LIMITS, typedStyles, type Stroke } from "@/portal/server/signatures/shared";

type Start = { ok: true; challengeId: string; emailed: boolean; maskedEmail: string } | { ok: false; error: string };
type Method = "TYPED" | "DRAWN" | "UPLOADED";

export function SigningPanel(props: {
  start: () => Promise<Start>;
  sign: (fd: FormData) => Promise<FormState>;
  defaultName: string;
  defaultDesignation: string;
  askEffectiveDate: boolean;
  consentText: string;
  consentVersion: string;
  documentLabel: string;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<Method>("TYPED");
  const [name, setName] = useState(props.defaultName);
  const [designation, setDesignation] = useState(props.defaultDesignation);
  const [style, setStyle] = useState<string>(typedStyles[0].key);
  const [strokes, setStrokes] = useState<Stroke[] | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [effective, setEffective] = useState("");
  const [consent, setConsent] = useState(false);
  const [challenge, setChallenge] = useState<Extract<Start, { ok: true }> | null>(null);
  const [code, setCode] = useState("");
  const [state, setState] = useState<FormState>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fields = state && !state.ok ? state.fields ?? {} : {};
  const typedOk = TYPED_NAME.test(name.trim());

  function ready(): string | null {
    if (name.trim().length < 2) return "Enter your full legal name.";
    if (method === "TYPED" && !typedOk) return "Typed signatures support Latin letters only. Draw or upload your signature instead.";
    if (method === "DRAWN" && !strokes?.length) return "Draw your signature in the box.";
    if (method === "UPLOADED" && !image) return "Upload an image of your signature.";
    if (props.askEffectiveDate && !effective) return "Choose the effective date.";
    if (!consent) return "Tick the box to agree to sign electronically.";
    return null;
  }

  function begin() {
    const why = ready();
    setLocalError(why);
    if (why) return;
    start(async () => {
      const r = await props.start();
      if (!r.ok) { setLocalError(r.error); return; }
      setChallenge(r);
      setCode("");
      setState(null);
    });
  }

  function submit() {
    if (!challenge) return;
    const fd = new FormData();
    fd.set("challengeId", challenge.challengeId);
    fd.set("code", code.trim());
    fd.set("method", method);
    fd.set("legalName", name.trim());
    fd.set("designation", designation.trim());
    fd.set("typedStyle", style);
    if (method === "DRAWN") fd.set("strokes", JSON.stringify(strokes));
    if (method === "UPLOADED" && image) fd.set("image", image);
    fd.set("effectiveDate", effective);
    fd.set("consent", consent ? "on" : "");
    fd.set("consentVersion", props.consentVersion);
    start(async () => {
      const r = await props.sign(fd);
      setState(r);
      if (r?.ok) router.refresh();
      else if (r && !r.ok && /expired|used|Start again|new code/i.test(r.error)) setChallenge(null);
    });
  }

  if (state?.ok) return <p role="status" className="alert alert-success">{state.message}</p>;

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="legalName" label="Full legal name" required error={fields.legalName}>
          <input id="legalName" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" disabled={!!challenge} />
        </Field>
        <Field name="designation" label="Your role" hint="Optional, like Director" error={fields.designation}>
          <input id="designation" className="input" value={designation} onChange={(e) => setDesignation(e.target.value)} maxLength={120} autoComplete="organization-title" disabled={!!challenge} />
        </Field>
      </div>

      <div role="tablist" aria-label="How to sign" className="grid grid-cols-3 gap-1 rounded-full bg-panel p-1">
        {([["TYPED", "Type"], ["DRAWN", "Draw"], ["UPLOADED", "Upload"]] as const).map(([m, l]) => (
          <button key={m} type="button" role="tab" aria-selected={method === m} disabled={!!challenge} onClick={() => setMethod(m)} className={`rounded-full px-3 py-2 text-sm font-semibold transition-colors ${method === m ? "bg-ink text-white" : "text-slate hover:text-ink"}`}>{l}</button>
        ))}
      </div>

      {method === "TYPED" ? (
        <fieldset className="grid gap-2" disabled={!!challenge}>
          <legend className="mb-2 text-sm font-semibold">Choose a style</legend>
          {!typedOk && name.trim() ? <p className="field-error">Typed signatures support Latin letters only. Draw or upload your signature instead.</p> : null}
          <div className="grid gap-2">
            {typedStyles.map((s) => (
              <label key={s.key} className={`flex cursor-pointer items-center gap-4 rounded-2xl border bg-white px-4 py-3 transition-colors ${style === s.key ? "border-orange ring-2 ring-orange/30" : "border-line hover:border-slate"}`}>
                <input type="radio" name="typedStyle" value={s.key} checked={style === s.key} onChange={() => setStyle(s.key)} className="sr-only" />
                <span className="w-16 shrink-0 text-xs font-semibold uppercase tracking-wider text-slate">{s.label}</span>
                <span className={`sig-ink sig-${s.key} ${name.trim().length > 20 ? "sig-long" : ""} block min-h-[3.4rem] min-w-0 flex-1 truncate`} aria-hidden>{typedOk ? name.trim() : "Your name"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : method === "DRAWN" ? (
        <DrawPad value={strokes} onChange={setStrokes} disabled={!!challenge} />
      ) : (
        <UploadSignature value={image} onChange={setImage} disabled={!!challenge} />
      )}
      {fields.signature ? <p className="field-error">{fields.signature}</p> : null}

      {props.askEffectiveDate ? (
        <Field name="effectiveDate" label="Effective date of the agreement" hint="The date the agreement takes effect. The actual signing time is recorded separately." error={fields.effectiveDate}>
          <input id="effectiveDate" type="date" className="input sm:w-56" value={effective} onChange={(e) => setEffective(e.target.value)} disabled={!!challenge} />
        </Field>
      ) : null}

      <label className="flex items-start gap-3 rounded-2xl bg-panel p-4 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={!!challenge} className="mt-0.5 h-4 w-4 shrink-0 accent-[#f2521d]" />
        <span>{props.consentText}</span>
      </label>
      {fields.consent ? <p className="field-error">{fields.consent}</p> : null}

      {localError ? <p role="alert" className="alert alert-error">{localError}</p> : null}

      {!challenge ? (
        <div><button type="button" className="btn btn-orange" onClick={begin} disabled={pending} aria-busy={pending}>{pending ? <><Spinner />Preparing</> : "Continue to sign"}</button></div>
      ) : (
        <div className="grid gap-3 rounded-2xl border border-orange/40 bg-[#fff8f3] p-5">
          {challenge.emailed ? (
            <Field name="code" label={`Enter the 6 digit code we emailed to ${challenge.maskedEmail}`} error={fields.code}>
              <input id="code" className="input sm:w-48 text-lg tracking-[.3em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </Field>
          ) : <p className="text-sm">Ready. Your signature will be applied to the exact version shown above.</p>}
          {state && !state.ok ? <p role="alert" className="alert alert-error">{state.error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-orange" onClick={submit} disabled={pending || (challenge.emailed && code.length !== 6)} aria-busy={pending}>{pending ? <><Spinner />Signing</> : `Sign ${props.documentLabel}`}</button>
            <button type="button" className="btn btn-light" onClick={() => { setChallenge(null); setState(null); }} disabled={pending}>Change my signature</button>
            {challenge.emailed ? <button type="button" className="btn btn-light" onClick={begin} disabled={pending}>Send a new code</button> : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** Signature Pad on a high DPI canvas, with undo and redo. Strokes are kept in a 1000 by 300 box. */
function DrawPad({ value, onChange, disabled }: { value: Stroke[] | null; onChange: (s: Stroke[] | null) => void; disabled: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<SignaturePad | null>(null);
  const groups = useRef<PointGroup[]>([]);
  const redo = useRef<PointGroup[]>([]);
  const [count, setCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  useEffect(() => {
    const c = canvas.current!;
    const p = new SignaturePad(c, { minWidth: 0.9, maxWidth: 3.2, penColor: "#14143c", velocityFilterWeight: 0.7, throttle: 8 });
    pad.current = p;
    let lastWidth = 0;
    const publish = () => {
      const w = c.offsetWidth, h = c.offsetHeight;
      const data = groups.current;
      setCount(data.length);
      setRedoCount(redo.current.length);
      if (!data.length || !w || !h) { onChange(null); return; }
      const t0 = data[0]!.points[0]?.time ?? 0;
      onChange(data.map((g) => g.points.map((pt) => ({ x: (pt.x / w) * DRAW_BOX.w, y: (pt.y / h) * DRAW_BOX.h, p: Math.max(0, Math.min(1, pt.pressure || 0.5)), t: Math.max(0, pt.time - t0) }))));
    };
    const fit = () => {
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      const w = c.offsetWidth;
      if (!w || w === lastWidth) return;
      // Scale the saved strokes to the new size, so rotating a phone keeps the drawing.
      const scale = lastWidth ? w / lastWidth : 1;
      lastWidth = w;
      c.width = w * ratio;
      c.height = c.offsetHeight * ratio;
      c.getContext("2d")!.scale(ratio, ratio);
      groups.current = groups.current.map((g) => ({ ...g, points: g.points.map((pt) => ({ ...pt, x: pt.x * scale, y: pt.y * scale })) }));
      p.fromData(groups.current);
    };
    p.addEventListener("endStroke", () => { groups.current = p.toData(); redo.current = []; publish(); });
    fit();
    const ro = new ResizeObserver(() => { fit(); publish(); });
    ro.observe(c);
    return () => { ro.disconnect(); p.off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (disabled) pad.current?.off(); else pad.current?.on(); }, [disabled]);

  const apply = () => {
    pad.current!.fromData(groups.current);
    setCount(groups.current.length);
    setRedoCount(redo.current.length);
    const c = canvas.current!;
    const data = groups.current;
    if (!data.length) { onChange(null); return; }
    const t0 = data[0]!.points[0]?.time ?? 0;
    onChange(data.map((g) => g.points.map((pt) => ({ x: (pt.x / c.offsetWidth) * DRAW_BOX.w, y: (pt.y / c.offsetHeight) * DRAW_BOX.h, p: Math.max(0, Math.min(1, pt.pressure || 0.5)), t: Math.max(0, pt.time - t0) }))));
  };
  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold" id="pad-label">Draw your signature with a finger, stylus, mouse or trackpad</p>
      <div className="relative rounded-2xl border border-line bg-white">
        <canvas ref={canvas} className="sig-pad block w-full cursor-crosshair rounded-2xl" aria-labelledby="pad-label" role="img" />
        <span aria-hidden className="pointer-events-none absolute inset-x-6 bottom-[22%] border-b border-dashed border-mist" />
        {!value ? <span aria-hidden className="pointer-events-none absolute left-6 top-4 text-sm text-mist">Sign here</span> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-light btn-sm" disabled={disabled || !count} onClick={() => { const g = groups.current.pop(); if (g) redo.current.push(g); apply(); }}>Undo</button>
        <button type="button" className="btn btn-light btn-sm" disabled={disabled || !redoCount} onClick={() => { const g = redo.current.pop(); if (g) groups.current.push(g); apply(); }}>Redo</button>
        <button type="button" className="btn btn-light btn-sm" disabled={disabled || !count} onClick={() => { redo.current = []; groups.current = []; apply(); }}>Clear</button>
      </div>
    </div>
  );
}

/**
 * Reads a PNG or JPEG locally, removes the paper background, trims to the ink and re-encodes as PNG.
 * Only that clean PNG is sent; the original file never leaves the device.
 */
function UploadSignature({ value, onChange, disabled }: { value: string | null; onChange: (v: string | null) => void; disabled: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    (async () => {
      try {
        const png = await clean(file, removeBg);
        if (!cancelled) { onChange(png); setError(null); }
      } catch (e) {
        if (!cancelled) { onChange(null); setError(e instanceof Error ? e.message : "That image could not be read."); }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, removeBg]);

  return (
    <div className="grid gap-3">
      <Field name="sig-file" label="Upload a photo or scan of your signature" hint="PNG or JPEG, up to 5 MB. Sign on plain white paper for the best result.">
        <input id="sig-file" type="file" accept="image/png,image/jpeg" className="input" disabled={disabled}
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setError(null);
            if (!f) { setFile(null); onChange(null); return; }
            if (!["image/png", "image/jpeg"].includes(f.type)) { setError("Choose a PNG or JPEG image."); setFile(null); onChange(null); return; }
            if (f.size > UPLOAD_LIMITS.rawBytes) { setError("That file is larger than 5 MB."); setFile(null); onChange(null); return; }
            setFile(f);
          }} />
      </Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} disabled={disabled} className="h-4 w-4 accent-[#f2521d]" /> Remove the white background</label>
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      {value ? (
        <div className="sig-checker grid place-items-center rounded-2xl border border-line p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="Preview of your uploaded signature" className="max-h-32 max-w-full" />
        </div>
      ) : null}
    </div>
  );
}

async function clean(file: File, removeBg: boolean): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (!isPng && !isJpeg) throw new Error("That file is not a PNG or JPEG image.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("That image could not be read.")); i.src = url; });
    if (img.naturalWidth < UPLOAD_LIMITS.minW || img.naturalHeight < UPLOAD_LIMITS.minH) throw new Error("That image is too small to print clearly. Use a sharper photo or scan.");
    // Work at a bounded size.
    const k = Math.min(1, 2400 / img.naturalWidth, 2400 / img.naturalHeight);
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;
    let minX = w, minY = h, maxX = -1, maxY = -1, ink = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!;
      if (removeBg) {
        // Soft edge: fully clear above 225, fully kept below 160.
        const a = lum >= 225 ? 0 : lum <= 160 ? 255 : Math.round(((225 - lum) / 65) * 255);
        px[i + 3] = Math.min(px[i + 3]!, a);
      }
      if (px[i + 3]! > 40 && lum < 200) { ink++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
    if (maxX < 0 || ink < 150) throw new Error("We could not find a signature in that image. Use a darker pen on white paper.");
    ctx.putImageData(data, 0, 0);
    const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.04) + 4;
    const sx = Math.max(0, minX - pad), sy = Math.max(0, minY - pad);
    const cw = Math.min(w, maxX + pad) - sx, ch = Math.min(h, maxY + pad) - sy;
    // Fit within the stored size, keeping it sharp enough for print.
    let scale = Math.min(1, 1600 / cw, 600 / ch);
    for (let attempt = 0; attempt < 4; attempt++) {
      const ow = Math.max(1, Math.round(cw * scale)), oh = Math.max(1, Math.round(ch * scale));
      if (ow < UPLOAD_LIMITS.minW || oh < UPLOAD_LIMITS.minH) {
        if (attempt === 0) throw new Error("After trimming, the signature is too small to print clearly. Use a larger photo.");
        break;
      }
      const out = document.createElement("canvas");
      out.width = ow; out.height = oh;
      out.getContext("2d")!.drawImage(c, sx, sy, cw, ch, 0, 0, ow, oh);
      const png = out.toDataURL("image/png");
      if (png.length * 0.75 <= UPLOAD_LIMITS.pngBytes) return png;
      scale *= 0.75;
    }
    throw new Error("That image is too detailed. Crop it closer to the signature.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
