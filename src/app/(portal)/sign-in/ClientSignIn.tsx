"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/portal/lib/auth-client";
import { Spinner } from "@/portal/components/forms";

/** Two steps: send a code to the email, then verify it. The same message is shown whether or not the email has an account. */
export function ClientSignIn({ initialEmail }: { initialEmail: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email: email.trim().toLowerCase(), type: "sign-in" });
    setBusy(false);
    if (error) {
      setError(error.status === 429 ? "Too many requests. Please wait a few minutes and try again." : "We could not send a code right now. Please try again.");
      return;
    }
    setInfo("If this email has an active Works Beyond portal, a 6 digit code is on its way. It expires in 10 minutes.");
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error } = await authClient.signIn.emailOtp({ email: email.trim().toLowerCase(), otp: code.trim() });
    if (error) {
      setBusy(false);
      setError(error.status === 429 ? "Too many attempts. Please wait a few minutes, then request a new code." : "That code is not valid or has expired. Check the latest email or request a new code.");
      return;
    }
    router.replace("/portal");
    router.refresh();
  }

  if (step === "email") {
    return (
      <form onSubmit={sendCode} className="grid gap-5" noValidate>
        <div>
          <label htmlFor="email" className="label">Email address</label>
          <input id="email" name="email" type="email" autoComplete="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(error)} />
        </div>
        {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
        <button className="btn btn-dark w-full" disabled={busy || !/^\S+@\S+\.\S+$/.test(email)}>{busy ? <><Spinner />Sending code</> : "Email me a sign in code"}</button>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="grid gap-5" noValidate>
      {info ? <p role="status" className="alert alert-info">{info}</p> : null}
      <div>
        <label htmlFor="code" className="label">6 digit code</label>
        <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus
          className="input text-center text-2xl font-semibold tracking-[.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-invalid={Boolean(error)} />
      </div>
      {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
      <button className="btn btn-dark w-full" disabled={busy || code.length !== 6}>{busy ? <><Spinner />Signing in</> : "Sign in"}</button>
      <div className="flex flex-wrap justify-between gap-3 text-sm">
        <button type="button" className="font-semibold text-ember hover:underline" onClick={() => { setStep("email"); setCode(""); setError(null); }}>Use a different email</button>
        <button type="button" className="font-semibold text-ember hover:underline disabled:opacity-50" disabled={busy} onClick={() => sendCode()}>Send a new code</button>
      </div>
    </form>
  );
}
