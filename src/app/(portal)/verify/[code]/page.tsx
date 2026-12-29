import type { Metadata } from "next";
import Link from "next/link";
import { AuthFrame } from "@/portal/components/AuthFrame";
import { verifyByCode } from "@/portal/server/signatures/service";
import { limitByIp } from "@/portal/server/rate-limit";
import { HashCheck } from "@/portal/components/signing/SigningBits";

export const metadata: Metadata = { title: "Verify a signed document" };

const ist = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long", timeStyle: "short" }).format(d);

export default async function VerifyCode({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!(await limitByIp("verify", 30, 600))) {
    return <AuthFrame eyebrow="Verification" title="Please wait" intro="Too many checks from this connection. Try again in a few minutes."><span /></AuthFrame>;
  }
  const r = await verifyByCode(code.slice(0, 40));
  if (!r || r.status !== "COMPLETED" || !r.signedSha256) {
    return (
      <AuthFrame eyebrow="Verification" title="No signed record found" intro="We could not find a completed, signed document for that code. Check the code at the foot of the page and try again.">
        <Link href="/verify" className="btn btn-dark">Try another code</Link>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame eyebrow="Verification" title="This is a genuine signed record" intro={`A ${r.documentType.toLowerCase()} signed with Works Beyond through a secure personal link.`}>
      <div className="grid gap-5">
        <dl className="grid gap-3 rounded-2xl bg-panel p-5 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-slate">Record</dt><dd className="font-semibold">{r.reference}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-slate">Completed</dt><dd className="font-semibold">{r.completedAt ? `${ist(r.completedAt)} IST` : ""}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-slate">Signers</dt><dd className="font-semibold">{r.signers}</dd></div>
          <div className="grid gap-1"><dt className="text-slate">Fingerprint of the signed PDF (SHA-256)</dt><dd className="break-all font-mono text-xs">{r.signedSha256}</dd></div>
        </dl>
        <HashCheck expected={r.signedSha256} />
        <p className="hint">Electronic signatures recorded by the portal. Names and contents are shown only to the people involved, after they sign in.</p>
      </div>
    </AuthFrame>
  );
}
