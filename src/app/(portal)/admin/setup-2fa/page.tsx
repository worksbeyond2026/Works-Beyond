import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/portal/components/AuthFrame";
import { requireAdmin } from "@/portal/server/auth/session";
import { TwoFactorSetup } from "./TwoFactorSetup";

export const metadata: Metadata = { title: "Set up two factor sign in" };

export default async function Page() {
  const admin = await requireAdmin({ allowWithout2fa: true });
  if (admin.twoFactorEnabled) redirect("/admin");
  return (
    <AuthFrame variant="admin" eyebrow="Admin security" title="Protect the admin panel" intro="Two factor sign in is required for admins. Use any authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.">
      <TwoFactorSetup />
    </AuthFrame>
  );
}
