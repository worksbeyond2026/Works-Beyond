"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/portal/lib/auth-client";
import { Icon } from "./icons";

export function SignOutButton({ to, className = "btn btn-light btn-sm", iconOnly = false }: { to: string; className?: string; iconOnly?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      aria-label={iconOnly ? "Sign out" : undefined}
      title={iconOnly ? "Sign out" : undefined}
      onClick={async () => {
        setBusy(true);
        await authClient.signOut();
        router.replace(to);
        router.refresh();
      }}
    >
      {iconOnly ? <Icon name="signout" className="h-[1.05rem] w-[1.05rem]" /> : busy ? "Signing out" : "Sign out"}
    </button>
  );
}
