import type { Metadata } from "next";
import { AuthFrame } from "@/portal/components/AuthFrame";
import { ResetForm } from "./ResetForm";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return (
    <AuthFrame variant="admin" eyebrow="Admin panel" title="Choose a new password">
      {!token || error ? <p className="alert alert-error">This reset link is not valid or has expired. Request a new one from the sign in page.</p> : <ResetForm token={token} />}
    </AuthFrame>
  );
}
