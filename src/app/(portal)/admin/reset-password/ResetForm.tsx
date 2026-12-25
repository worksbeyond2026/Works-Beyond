"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/portal/lib/auth-client";
import { Spinner } from "@/portal/components/forms";

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="grid gap-5" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const pw = String(f.get("password"));
      if (pw.length < 12) { setError("Use at least 12 characters."); return; }
      if (pw !== String(f.get("confirm"))) { setError("The two passwords do not match."); return; }
      setBusy(true); setError(null);
      const { error } = await authClient.resetPassword({ newPassword: pw, token });
      setBusy(false);
      if (error) { setError("This reset link is not valid or has expired. Request a new one."); return; }
      router.replace("/admin/sign-in");
    }}>
      <div><label htmlFor="password" className="label">New password</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required className="input" /><p className="hint">At least 12 characters. A long passphrase is best.</p></div>
      <div><label htmlFor="confirm" className="label">Repeat the password</label><input id="confirm" name="confirm" type="password" autoComplete="new-password" required className="input" /></div>
      {error ? <p role="alert" className="alert alert-error">{error}</p> : null}
      <button className="btn btn-dark w-full" disabled={busy}>{busy ? <><Spinner />Saving</> : "Save new password"}</button>
    </form>
  );
}
