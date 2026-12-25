import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/portal/components/AuthFrame";

export const metadata: Metadata = { title: "Verify a signed document" };

async function go(f: FormData) {
  "use server";
  const code = String(f.get("code") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
  redirect(`/verify/${code || "unknown"}`);
}

export default function VerifyPage() {
  return (
    <AuthFrame eyebrow="Verification" title="Verify a signed document" intro="Enter the code printed at the foot of every page of a document signed through Works Beyond.">
      <form action={go} className="grid gap-4">
        <label htmlFor="code" className="text-sm font-semibold">Verification code</label>
        <input id="code" name="code" className="input uppercase tracking-wider" maxLength={30} autoComplete="off" required />
        <button className="btn btn-dark">Check</button>
      </form>
    </AuthFrame>
  );
}
