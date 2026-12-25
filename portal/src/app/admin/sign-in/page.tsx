import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/AuthFrame";
import { getActor } from "@/server/auth/session";
import { AdminSignIn } from "./AdminSignIn";

export const metadata: Metadata = { title: "Admin sign in" };

export default async function AdminSignInPage() {
  const actor = await getActor();
  if (actor?.role === "ADMIN") redirect("/admin");
  return (
    <AuthFrame eyebrow="Admin panel" title="Sign in" intro="Password and authenticator code required.">
      <AdminSignIn />
    </AuthFrame>
  );
}
