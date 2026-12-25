"use client";
import { useState } from "react";
import Link from "next/link";
import { authClient } from "@/portal/lib/auth-client";
import { Spinner } from "@/portal/components/forms";

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  if (sent) return <p role="status" className="alert alert-info">If that email belongs to an admin account, a reset link is on its way. <Link href="/admin/sign-in" className="font-semibold underline">Back to sign in</Link></p>;
  return (
    <form className="grid gap-5" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      await authClient.requestPasswordReset({ email: String(new FormData(e.currentTarget).get("email")).trim().toLowerCase(), redirectTo: "/admin/reset-password" });
      setBusy(false);
      setSent(true); // same outcome either way: no account enumeration
    }}>
      <div><label htmlFor="email" className="label">Email</label><input id="email" name="email" type="email" required autoComplete="username" className="input" /></div>
      <button className="btn btn-dark w-full" disabled={busy}>{busy ? <><Spinner />Sending</> : "Email me a reset link"}</button>
    </form>
  );
}
