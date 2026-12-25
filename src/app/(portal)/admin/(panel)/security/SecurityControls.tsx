"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/portal/lib/auth-client";
import { Spinner } from "@/portal/components/forms";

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
      if (error) { setMsg({ ok: false, text: "Your current password is not correct." }); return; }
      form.reset();
      setMsg({ ok: true, text: "Password changed. Other devices were signed out." });
    }}>
      <div><label htmlFor="currentPassword" className="label">Current password</label><input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required className="input" /></div>
      <div><label htmlFor="newPassword" className="label">New password</label><input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={12} required className="input" /></div>
      <div><label htmlFor="confirm" className="label">Repeat new password</label><input id="confirm" name="confirm" type="password" autoComplete="new-password" required className="input" /></div>
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`alert ${msg.ok ? "alert-success" : "alert-error"}`}>{msg.text}</p> : null}
      <button className="btn btn-dark" disabled={busy}>{busy ? <><Spinner />Saving</> : "Change password"}</button>
    </form>
  );
}
