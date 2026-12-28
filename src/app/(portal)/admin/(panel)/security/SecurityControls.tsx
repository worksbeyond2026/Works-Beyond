"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/portal/lib/auth-client";
import { Spinner, PasswordInput } from "@/portal/components/forms";

export function RevokeOthers() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className="btn btn-danger btn-sm mt-5" disabled={busy} onClick={async () => { setBusy(true); await authClient.revokeOtherSessions(); setBusy(false); router.refresh(); }}>
      {busy ? "Signing out" : "Sign out every other device"}
    </button>
  );
}

export function ChangePassword() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form className="mt-5 grid gap-4" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const f = new FormData(form);
      const next = String(f.get("newPassword"));
      if (next.length < 12) { setMsg({ ok: false, text: "Use at least 12 characters." }); return; }
      if (next !== String(f.get("confirm"))) { setMsg({ ok: false, text: "The new passwords do not match." }); return; }
      setBusy(true);
      const { error } = await authClient.changePassword({ currentPassword: String(f.get("currentPassword")), newPassword: next, revokeOtherSessions: true });
      setBusy(false);
      if (error) { setMsg({ ok: false, text: error.code === "INVALID_PASSWORD" ? "Your current password is not correct." : error.status === 429 ? "Too many attempts. Please wait a few minutes." : "The password could not be changed. Please try again." }); return; }
      form.reset();
      setMsg({ ok: true, text: "Password changed. Other devices were signed out." });
    }}>
      <div><label htmlFor="currentPassword" className="label">Current password</label><PasswordInput id="currentPassword" name="currentPassword" autoComplete="current-password" required /></div>
      <div><label htmlFor="newPassword" className="label">New password</label><PasswordInput id="newPassword" name="newPassword" autoComplete="new-password" minLength={12} required /></div>
      <div><label htmlFor="confirm" className="label">Repeat new password</label><PasswordInput id="confirm" name="confirm" autoComplete="new-password" required /></div>
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`alert ${msg.ok ? "alert-success" : "alert-error"}`}>{msg.text}</p> : null}
      <button className="btn btn-dark" disabled={busy}>{busy ? <><Spinner />Saving</> : "Change password"}</button>
    </form>
  );
}
