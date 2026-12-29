import type { Metadata } from "next";
import { AuthFrame } from "@/portal/components/AuthFrame";
import { ForgotForm } from "./ForgotForm";

export const metadata: Metadata = { title: "Reset admin password" };

export default function Page() {
  return (
    <AuthFrame variant="admin" eyebrow="Admin panel" title="Reset your password" intro="Enter your admin email. If it matches an admin account, we will email a reset link that works once for 30 minutes.">
      <ForgotForm />
    </AuthFrame>
  );
}
