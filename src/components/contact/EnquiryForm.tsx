"use client";

import { useEffect, useId, useRef, useState } from "react";
import { services } from "@/content/services";
import { BUDGETS, TIMELINES, CONTACT_PREFS, PACKAGE_OPTIONS, MESSAGE_MAX, enquirySchema, enquiryWhatsAppText } from "@/lib/enquiry";
import { whatsappHref } from "@/config/site";
import { WhatsAppIcon } from "@/components/ui/Icons";
import { Button } from "@/components/ui/Button";
import { gsap, prefersReducedMotion } from "@/lib/gsap";
import { track } from "@/lib/analytics";
import { getAttribution } from "@/lib/attribution";

type Status = "idle" | "sending" | "done" | "error";
type Errors = Partial<Record<string, string>>;

const STEPS = ["What we're making", "The project", "About you"] as const;

const STEP_FIELDS: string[][] = [["services"], ["message", "package", "budget", "timeline"], ["name", "email", "phone", "company", "contactPref", "consent"]];

export function EnquiryForm() {
  const uid = useId();
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const startedAt = useRef(0);
  const doneRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [serverError, setServerError] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [waUrl, setWaUrl] = useState("");
  const [data, setData] = useState({
    services: [] as string[],
    package: "" as string,
    budget: "" as string,
    timeline: "" as string,
    message: "",
    name: "",
    email: "",
    phone: "",
    company: "",
    contactPref: "WhatsApp" as string,
    consent: false,
    website: "",
  });

  // Preselect a service when arriving from a service page (?service=slug).
  useEffect(() => {
    startedAt.current = Date.now();
    const q = new URLSearchParams(window.location.search);
    const s = q.get("service");
    const pk = q.get("package");
    const pick = {
      ...(s && services.some((x) => x.slug === s) ? { services: [s] } : {}),
      ...(pk && PACKAGE_OPTIONS.some((x) => x.id === pk) ? { package: pk } : {}),
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL
    if (Object.keys(pick).length) setData((d) => ({ ...d, ...pick }));
  }, []);

  useEffect(() => {
    if (status !== "done") return;
    doneRef.current?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    doneRef.current?.focus({ preventScroll: true });
  }, [status]);

  const set = <K extends keyof typeof data>(k: K, v: (typeof data)[K]) => {
    setData((d) => ({ ...d, [k]: v }));
    if (errors[k as string]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const payload = () => ({
    ...data,
    attribution: getAttribution(),
    package: data.package || undefined,
    budget: data.budget || undefined,
    timeline: data.timeline || undefined,
    startedAt: startedAt.current || Date.now(),
  });

  const validate = (fields: string[]) => {
    const r = enquirySchema.safeParse(payload());
    if (r.success) return {};
    const e: Errors = {};
    for (const i of r.error.issues) {
      const k = String(i.path[0]);
      if (fields.includes(k) && !e[k]) e[k] = i.message;
    }
    return e;
  };

  const animateTo = (next: number) => {
    const el = panel.current;
    const done = () => { setStep(next); requestAnimationFrame(() => heading.current?.focus()); };
    if (!el || prefersReducedMotion()) return done();
    const dir = next > step ? 1 : -1;
    gsap.to(el, {
      x: -40 * dir, autoAlpha: 0, duration: 0.3, ease: "power2.in",
      onComplete: () => { done(); gsap.fromTo(el, { x: 40 * dir, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.6, ease: "expo.out" }); },
    });
  };

  const next = () => {
    const e = validate(STEP_FIELDS[step]);
    setErrors(e);
    if (Object.keys(e).length) {
      const first = Object.keys(e)[0];
      document.getElementById(`${uid}-${first}`)?.focus();
      return;
    }
    animateTo(step + 1);
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (status === "sending") return; // Enter pressed again while the first send is in flight
    if (step < STEPS.length - 1) return next();
    const e = validate(STEP_FIELDS.flat());
    setErrors(e);
    if (Object.keys(e).length) {
      const firstStep = STEP_FIELDS.findIndex((f) => f.some((k) => e[k]));
      if (firstStep !== step) animateTo(firstStep);
      return;
    }
    const sent = payload();
    const url = whatsappHref(enquiryWhatsAppText(sent));
    if (!url) {
      setServerError("WhatsApp isn't available right now. Please call or email us using the details on this page.");
      setStatus("error");
      return;
    }
    setStatus("sending");
    setServerError("");
    track("form_submit", { form: "enquiry", services: data.services.join(",") });
    try {
      // The server checks the enquiry (and emails it too, once email is set up). Only a field problem
      // stops the visitor: any other hiccup must not keep them from reaching us on WhatsApp.
      const res = await fetch("/api/enquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent), signal: AbortSignal.timeout(6000) });
      if (res.status === 422) {
        const json = (await res.json().catch(() => ({}))) as { error?: string; fieldErrors?: Errors };
        if (json.fieldErrors) {
          setErrors(json.fieldErrors);
          const firstStep = STEP_FIELDS.findIndex((f) => f.some((k) => json.fieldErrors![k]));
          if (firstStep !== -1 && firstStep !== step) animateTo(firstStep);
        }
        setServerError(json.error || "Some details need another look.");
        setStatus("error");
        return;
      }
    } catch {
      // offline or slow: WhatsApp still carries the enquiry
    }
    // Conversion event (consent-gated inside track). No personal data: services and channel only.
    track("generate_lead", { services: sent.services.join(","), package: sent.package || "none", contact_pref: sent.contactPref, budget_given: Boolean(sent.budget), source: sent.attribution?.source || sent.attribution?.referrer || "direct" });
    setWaUrl(url);
    setStatus("done");
    // Same tab, so no pop up blocker gets in the way; on phones this opens the WhatsApp app.
    window.setTimeout(() => window.location.assign(url), 900);
  };

  if (status === "done") {
    return (
      <div ref={doneRef} role="status" tabIndex={-1} className="py-10 outline-none">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-[radial-gradient(120%_120%_at_30%_20%,#3ee07b_0%,#25d366_45%,#128c4a_100%)] text-white shadow-[0_12px_28px_-10px_rgb(37_211_102/.8)]"><WhatsAppIcon className="h-7 w-7" /></span>
        <p className="t-2 grad mt-8">Almost there, {data.name.split(" ")[0]}.</p>
        <p className="lead mt-6 text-muted">
          WhatsApp is opening with your enquiry written out. Press <strong className="text-ink">send</strong> in WhatsApp so it reaches us, and we will reply there.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a href={waUrl} className="btn btn-orange"><WhatsAppIcon className="h-5 w-5" /><span>Open WhatsApp</span></a>
          <span className="text-sm text-muted">Not opening? Tap the button.</span>
        </div>
      </div>
    );
  }

  const fieldProps = (k: string) => ({
    id: `${uid}-${k}`,
    "aria-invalid": errors[k] ? true : undefined,
    "aria-describedby": errors[k] ? `${uid}-${k}-err` : undefined,
  });
  const err = (k: string) => (errors[k] ? <p id={`${uid}-${k}-err`} className="err">{errors[k]}</p> : null);

  return (
    <form onSubmit={submit} noValidate aria-describedby={`${uid}-progress`}>
      {/* progress: one dot per step, the current one orange */}
      <div id={`${uid}-progress`} className="mb-12 flex items-center gap-4">
        <ol className="flex items-center gap-2" aria-label="Form progress">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className="flex items-center gap-2">
              <span className={`block h-2.5 w-2.5 rounded-full transition-all duration-500 ${i === step ? "scale-125 bg-orange" : i < step ? "bg-ink" : "bg-ink/15"}`} />
              <span className="sr-only">{`Step ${i + 1}: ${s}${i < step ? " (done)" : ""}`}</span>
            </li>
          ))}
        </ol>
        <span className="text-sm text-muted">Step {step + 1} of {STEPS.length}</span>
      </div>

      {/* honeypot */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        {/* neutral id/label so browser autofill (which keys off words like "website" or "url") never fills it for a real visitor */}
        <label htmlFor={`${uid}-hp`}>Leave this empty</label>
        <input id={`${uid}-hp`} type="text" tabIndex={-1} autoComplete="off" data-1p-ignore data-lpignore="true" value={data.website} onChange={(e) => set("website", e.target.value)} />
      </div>

      <div ref={panel}>
        <h2 ref={heading} tabIndex={-1} className="t-3 mb-8 outline-none">
          {step === 0 ? "What can we make for you?" : step === 1 ? "Tell us about the project." : "How do we reach you?"}
        </h2>

        {step === 0 ? (
          <fieldset aria-describedby={errors.services ? `${uid}-services-err` : undefined}>
            <legend className="mb-5 text-muted">Choose everything that applies.</legend>
            <div id={`${uid}-services`} tabIndex={-1} className="flex flex-wrap gap-2.5 outline-none">
              {[...services.map((s) => ({ v: s.slug, l: s.name })), { v: "not-sure", l: "Not sure yet" }].map((o) => {
                const on = data.services.includes(o.v);
                return (
                  <button
                    key={o.v}
                    type="button"
                    className="chip"
                    data-on={on}
                    aria-pressed={on}
                    onClick={() => set("services", on ? data.services.filter((x) => x !== o.v) : [...data.services, o.v])}
                  >
                    <span className="chip-dot" aria-hidden />
                    {o.l}
                  </button>
                );
              })}
            </div>
            <div className="mt-3">{err("services")}</div>
          </fieldset>
        ) : null}

        {step === 1 ? (
          <div className="grid gap-10">
            <div className="field">
              <label htmlFor={`${uid}-message`}>What&apos;s the idea? Goals, audience, anything you already have.</label>
              <textarea {...fieldProps("message")} rows={5} maxLength={MESSAGE_MAX} value={data.message} onChange={(e) => set("message", e.target.value)} />
              <p className="mt-2 text-right text-xs text-muted" aria-live="polite">{data.message.length > MESSAGE_MAX - 200 ? `${MESSAGE_MAX - data.message.length} characters left` : ""}</p>
              {err("message")}
            </div>
            <div className="field">
              <label htmlFor={`${uid}-package`}>Interested in one of our packages? <span className="text-muted">(optional)</span></label>
              <select {...fieldProps("package")} value={data.package} onChange={(e) => set("package", e.target.value)}>
                <option value="">No package, a custom project</option>
                {[...new Set(PACKAGE_OPTIONS.map((p) => p.group))].map((g) => (
                  <optgroup key={g} label={g}>
                    {PACKAGE_OPTIONS.filter((p) => p.group === g).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </optgroup>
                ))}
              </select>
              {err("package")}
            </div>
            <fieldset>
              <legend className="mb-4 text-[0.95rem] font-medium">Budget range <span className="text-muted">(optional)</span></legend>
              <div className="flex flex-wrap gap-2.5">
                {BUDGETS.map((b) => (
                  <button key={b} type="button" className="chip" data-on={data.budget === b} aria-pressed={data.budget === b} onClick={() => set("budget", data.budget === b ? "" : b)}>
                    <span className="chip-dot" aria-hidden />{b}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-4 text-[0.95rem] font-medium">Timeline <span className="text-muted">(optional)</span></legend>
              <div className="flex flex-wrap gap-2.5">
                {TIMELINES.map((t) => (
                  <button key={t} type="button" className="chip" data-on={data.timeline === t} aria-pressed={data.timeline === t} onClick={() => set("timeline", data.timeline === t ? "" : t)}>
                    <span className="chip-dot" aria-hidden />{t}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="grid gap-8 sm:grid-cols-2">
            <div className="field">
              <label htmlFor={`${uid}-name`}>Your name</label>
              <input {...fieldProps("name")} autoComplete="name" value={data.name} onChange={(e) => set("name", e.target.value)} />
              {err("name")}
            </div>
            <div className="field">
              <label htmlFor={`${uid}-email`}>Email</label>
              <input {...fieldProps("email")} type="email" inputMode="email" autoComplete="email" value={data.email} onChange={(e) => set("email", e.target.value)} />
              {err("email")}
            </div>
            <div className="field">
              <label htmlFor={`${uid}-phone`}>Phone or WhatsApp <span className="text-muted">(optional)</span></label>
              <input {...fieldProps("phone")} type="tel" inputMode="tel" autoComplete="tel" value={data.phone} onChange={(e) => set("phone", e.target.value)} />
              {err("phone")}
            </div>
            <div className="field">
              <label htmlFor={`${uid}-company`}>Business name <span className="text-muted">(optional)</span></label>
              <input {...fieldProps("company")} autoComplete="organization" value={data.company} onChange={(e) => set("company", e.target.value)} />
            </div>
            <fieldset className="sm:col-span-2">
              <legend className="mb-4 text-[0.95rem] font-medium">Best way to reply</legend>
              <div className="flex flex-wrap gap-2.5">
                {CONTACT_PREFS.map((c) => (
                  <button key={c} type="button" className="chip" data-on={data.contactPref === c} aria-pressed={data.contactPref === c} onClick={() => set("contactPref", c)}>
                    <span className="chip-dot" aria-hidden />{c}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="sm:col-span-2">
              <label className="flex cursor-pointer items-start gap-3">
                <input {...fieldProps("consent")} type="checkbox" checked={data.consent} onChange={(e) => set("consent", e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#F2521D]" />
                <span className="text-muted">I agree that Works Beyond may use these details to reply to my enquiry, as described in the <a href="/privacy" className="link-u text-ink">privacy policy</a>.</span>
              </label>
              <div className="mt-2">{err("consent")}</div>
            </div>
          </div>
        ) : null}
      </div>

      {serverError ? <p role="alert" className="mt-8 rounded-2xl border border-[#b42318]/30 bg-[#b42318]/5 px-5 py-4 text-[#b42318]">{serverError}</p> : null}

      <div className="mt-12 flex flex-wrap items-center gap-3">
        {step > 0 ? <Button variant="ghost" onClick={() => animateTo(step - 1)}>Back</Button> : null}
        {step < STEPS.length - 1 ? (
          <Button type="button" onClick={next} arrow>Continue</Button>
        ) : (
          <button type="submit" disabled={status === "sending"} className="btn btn-orange disabled:cursor-wait disabled:opacity-60">
            <WhatsAppIcon className="h-5 w-5" /><span>{status === "sending" ? "Opening WhatsApp…" : "Continue on WhatsApp"}</span>
          </button>
        )}
      </div>
      {step === STEPS.length - 1 ? <p className="mt-4 text-sm text-muted">WhatsApp opens with your enquiry ready. Press send there and it reaches us straight away.</p> : null}
      <p className="sr-only" aria-live="polite">{status === "sending" ? "Opening WhatsApp with your enquiry" : ""}</p>
    </form>
  );
}
