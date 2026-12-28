"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/portal/lib/auth-client";
import { Spinner, PasswordInput } from "@/portal/components/forms";

export function AdminSignIn() {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "totp">("password");
  const [useBackup, setUseBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) { setStep("totp"); return; }
    done(); // first sign-in before two-factor is set up: the panel sends you to set it up
  }

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    setBusy(true); setError(null);
    const { error } = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice: false })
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

  if (step === "totp") {
    return (
      <form onSubmit={verify} className="grid gap-5" noValidate>
        <div>
          <label htmlFor="code" className="label">{useBackup ? "Backup code" : "Authenticator code"}</label>
          <input id="code" name="code" required autoFocus autoComplete="one-time-code" inputMode={useBackup ? "text" : "numeric"} maxLength={useBackup ? 24 : 6}
            className="input text-center text-xl font-semibold tracking-[.3em]" aria-invalid={Boolean(error)} />
        </div>
        {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
        <button className="btn btn-dark w-full" disabled={busy}>{busy ? <><Spinner />Verifying</> : "Verify and sign in"}</button>
        <button type="button" className="text-sm font-semibold text-ember hover:underline" onClick={() => { setUseBackup(!useBackup); setError(null); }}>
          {useBackup ? "Use my authenticator app instead" : "Lost your phone? Use a backup code"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={signIn} className="grid gap-5" noValidate>
      <div><label htmlFor="email" className="label">Email</label><input id="email" name="email" type="email" autoComplete="username" required className="input" /></div>
      <div><label htmlFor="password" className="label">Password</label><PasswordInput id="password" name="password" autoComplete="current-password" required /></div>
      {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
      <button className="btn btn-dark w-full" disabled={busy}>{busy ? <><Spinner />Signing in</> : "Continue"}</button>
      <Link href="/admin/forgot-password" className="text-center text-sm font-semibold text-ember hover:underline">Forgot your password?</Link>
    </form>
  );
}
