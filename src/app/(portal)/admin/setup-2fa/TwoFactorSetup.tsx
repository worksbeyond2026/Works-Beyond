"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { authClient } from "@/portal/lib/auth-client";
import { Spinner, PasswordInput } from "@/portal/components/forms";

export function TwoFactorSetup() {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "scan" | "codes">("password");
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const [opening, startOpening] = useTransition();

  async function copyCodes() {
    try { await navigator.clipboard.writeText(codes.join("\n")); setCopied("yes"); }
    catch { setCopied("no"); }
  }

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { data, error } = await authClient.twoFactor.enable({ password: String(new FormData(e.currentTarget).get("password")), issuer: "Works Beyond" });
    setBusy(false);
    if (error || !data || !("totpURI" in data)) { setError("That password is not correct."); return; }
    setQr(await QRCode.toDataURL(data.totpURI, { margin: 1, width: 220, color: { dark: "#0d0d0f", light: "#ffffff" } }));
    setSecret(new URL(data.totpURI).searchParams.get("secret") ?? "");
    setCodes(data.backupCodes);
    setStep("scan");
  }

  async function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await authClient.twoFactor.verifyTotp({ code: String(new FormData(e.currentTarget).get("code")).trim() });
    setBusy(false);
    if (error) { setError("That code is not valid. Enter the current 6 digit code from your app."); return; }
    setStep("codes");
  }

  if (step === "password") {
    return (
      <form key="password" onSubmit={start} className="grid gap-5">
        <div><label htmlFor="password" className="label">Confirm your password</label><PasswordInput id="password" name="password" autoComplete="current-password" required /></div>
        {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
        <button className="btn btn-dark w-full" disabled={busy}>{busy ? <><Spinner />Checking</> : "Continue"}</button>
      </form>
    );
  }

  if (step === "scan") {
    return (
      <form key="scan" onSubmit={confirm} className="grid gap-5" autoComplete="off">
        <p className="text-sm text-slate">Scan this code with your authenticator app, then enter the 6 digit code it shows.</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
        {qr ? <img src={qr} alt="QR code for your authenticator app" width={220} height={220} className="mx-auto rounded-2xl ring-1 ring-line" /> : null}
        <details className="text-sm"><summary className="cursor-pointer font-semibold text-ember">Cannot scan? Enter the key by hand</summary><code className="mt-2 block break-all rounded-xl bg-panel p-3 font-mono">{secret}</code></details>
        <div><label htmlFor="code" className="label">6 digit code</label><input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required className="input text-center text-xl font-semibold tracking-[.3em]" /></div>
        {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
        <button className="btn btn-dark w-full" disabled={busy}>{busy ? <><Spinner />Verifying</> : "Turn on two factor sign in"}</button>
      </form>
    );
  }

  return (
    <div className="grid gap-5">
      <p role="status" className="alert alert-success">Two factor sign in is on.</p>
      <p className="text-sm text-slate">Save these backup codes somewhere safe, such as your password manager. Each works once if you lose your phone. They will not be shown again.</p>
      <ul className="grid grid-cols-2 gap-2 rounded-2xl bg-panel p-4 font-mono text-sm">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <button type="button" className="btn btn-light w-full" onClick={copyCodes}>{copied === "yes" ? "Copied" : "Copy codes"}</button>
      {copied === "no" ? <p role="alert" className="alert alert-error">Your browser blocked copying. Select the codes above and copy them by hand.</p> : <span role="status" className="sr-only">{copied === "yes" ? "Backup codes copied" : ""}</span>}
      <button type="button" className="btn btn-dark w-full" disabled={opening} aria-busy={opening} onClick={() => startOpening(() => { router.replace("/admin"); router.refresh(); })}>{opening ? <><Spinner />Opening the admin panel</> : "I saved them. Open the admin panel"}</button>
    </div>
  );
}
