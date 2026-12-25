import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/portal/components/AuthFrame";
import { getActor } from "@/portal/server/auth/session";
import { ClientSignIn } from "./ClientSignIn";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ email?: string; activated?: string }> }) {
  const actor = await getActor();
  if (actor?.role === "CLIENT") redirect("/portal");
  const { email, activated } = await searchParams;
  return (
    <AuthFrame
      eyebrow="Client portal"
      title={activated ? "Your portal is ready" : "Sign in"}
      intro={activated ? "Your account is active. We will email you a one time code to sign in." : "Enter the email address your Works Beyond invitation was sent to. We will email you a one time code."}
    >
      <ClientSignIn initialEmail={typeof email === "string" ? email.slice(0, 254) : ""} />
    </AuthFrame>
  );
}
