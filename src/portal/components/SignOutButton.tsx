"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/portal/lib/auth-client";

export function SignOutButton({ to, className = "btn btn-light btn-sm" }: { to: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await authClient.signOut();
        router.replace(to);
        router.refresh();
      }}
    >
      {busy ? "Signing out" : "Sign out"}
    </button>
  );
}
