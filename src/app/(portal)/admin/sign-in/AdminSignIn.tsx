"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/portal/lib/auth-client";
import { Spinner, PasswordInput } from "@/portal/components/forms";
import { Icon } from "@/portal/components/icons";

/** Six boxes over one real input: typing, pasting and phone code suggestions all go to the input. */
function CodeBoxes({ value, onChange, invalid }: { value: string; onChange: (v: string) => void; invalid: boolean }) {
  return (
    <div className="otp" data-invalid={invalid}>
      <input id="code" name="code" type="text" required autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={6} pattern="[0-9]*"
        className="otp-input" aria-invalid={invalid} aria-describedby="code-hint"
        value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />
      <div aria-hidden className="grid grid-cols-6 gap-2 sm:gap-2.5">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="otp-cell" data-active={i === Math.min(value.length, 5)}>
            {value[i] ?? (i === value.length ? <span className="otp-caret" /> : null)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Steps({ step }: { step: 1 | 2 }) {
  return (
    <ol aria-label={`Step ${step} of 2`} className="mb-7 flex items-center gap-2 text-xs font-semibold text-slate">
      {["Password", "Authenticator"].map((l, i) => (
        <li key={l} className="flex items-center gap-2">
          <span className={`grid h-6 w-6 place-items-center rounded-full text-[.7rem] ${i + 1 < step ? "bg-ink text-white" : i + 1 === step ? "bg-orange text-white shadow-[0_0_0_4px_rgb(242_82_29/.15)]" : "bg-white text-slate ring-1 ring-line-2"}`}>
            {i + 1 < step ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
          </span>
          <span className={i + 1 === step ? "text-ink" : ""}>{l}</span>
          {i === 0 ? <span className="mx-1 h-px w-8 bg-line-2" /> : null}
        </li>
      ))}
    </ol>
  );
}

export function AdminSignIn() {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "totp">("password");
  const [useBackup, setUseBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");

  const done = () => { router.replace("/admin"); router.refresh(); };

  async function signIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError(null);
    const { data, error } = await authClient.signIn.email({ email: String(f.get("email")).trim().toLowerCase(), password: String(f.get("password")) });
    setBusy(false);
    if (error) {
      // One message for every failure: no hint whether the email exists.
      setError(error.status === 429 ? "Too many attempts. Please wait a few minutes." : "The email or password is not correct.");
      return;
    }
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) { setCode(""); setStep("totp"); return; }
    done(); // first sign-in before two-factor is set up: the panel sends you to set it up
  }

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code: code.trim(), trustDevice: false })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice: false });
    setBusy(false);
    if (error) {
      // The password step is only remembered for 10 minutes and 5 tries; after that it has to be done again.
      if (error.code === "INVALID_TWO_FACTOR_COOKIE" || error.code === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE") {
        setStep("password"); setUseBackup(false);
        setError("That sign in step expired. Enter your password again, then the newest code from your app.");
        return;
      }
      setError(error.status === 429 ? "Too many attempts. Please wait a few minutes."
        : error.code === "INVALID_CODE" || error.code === "INVALID_BACKUP_CODE" ? "That code is not valid. Try the latest code from your app."
        : "We could not check the code right now. Please try again.");
      return;
    }
    done();
  }

  // Each step gets its own key, so React builds a fresh form: without it the email box would be
  // reused as the code box and keep the email in it.
  if (step === "totp") {
    return (
      <form key="totp" onSubmit={verify} className="grid gap-5" noValidate autoComplete="off">
        <Steps step={2} />
        <div>
          <label htmlFor="code" className="label">{useBackup ? "Backup code" : "Authenticator code"}</label>
          {useBackup ? (
            <input id="code" name="code" type="text" required autoFocus autoComplete="off" maxLength={24} spellCheck={false}
              className="input text-center font-mono text-lg tracking-[.2em]" aria-invalid={Boolean(error)} aria-describedby="code-hint"
              value={code} onChange={(e) => setCode(e.target.value.slice(0, 24))} />
          ) : <CodeBoxes value={code} onChange={setCode} invalid={Boolean(error)} />}
          <p id="code-hint" className="hint">{useBackup ? "One of the codes you saved when you set up two factor sign in." : "The 6 digit code your authenticator app shows for Works Beyond."}</p>
        </div>
        {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
        <button className="btn btn-dark h-12 w-full" disabled={busy || (!useBackup && code.length < 6)}>{busy ? <><Spinner />Verifying</> : <>Verify and sign in<Icon name="arrow" className="h-4 w-4" /></>}</button>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <button type="button" className="font-semibold text-slate hover:text-ink" onClick={() => { setStep("password"); setUseBackup(false); setCode(""); setError(null); }}>Back</button>
          <button type="button" className="font-semibold text-ember hover:underline" onClick={() => { setUseBackup(!useBackup); setCode(""); setError(null); }}>
            {useBackup ? "Use my authenticator app instead" : "Lost your phone? Use a backup code"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form key="password" onSubmit={signIn} className="grid gap-5" noValidate>
      <Steps step={1} />
      <div>
        <label htmlFor="email" className="label">Email</label>
        <div className="relative">
          <Icon name="mail" className="pointer-events-none absolute left-3.5 top-1/2 h-[1.15rem] w-[1.15rem] -translate-y-1/2 text-mist" />
          <input id="email" name="email" type="email" autoComplete="username" required placeholder="you@worksbeyond.com" className="input h-12 !pl-11" />
        </div>
      </div>
      <div>
        <div className="flex items-baseline justify-between"><label htmlFor="password" className="label">Password</label><Link href="/admin/forgot-password" className="text-xs font-semibold text-ember hover:underline">Forgot password?</Link></div>
        <div className="relative">
          <Icon name="lock" className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-[1.15rem] w-[1.15rem] -translate-y-1/2 text-mist" />
          <PasswordInput id="password" name="password" autoComplete="current-password" required className="input h-12 !pl-11" />
        </div>
      </div>
      {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
      <button className="btn btn-dark mt-1 h-12 w-full" disabled={busy}>{busy ? <><Spinner />Signing in</> : <>Continue<Icon name="arrow" className="h-4 w-4" /></>}</button>
    </form>
  );
}
