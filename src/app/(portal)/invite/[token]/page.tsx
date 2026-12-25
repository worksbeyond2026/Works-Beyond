import type { Metadata } from "next";
import Link from "next/link";
import { AuthFrame } from "@/portal/components/AuthFrame";
import { SubmitButton } from "@/portal/components/forms";
import { checkInvitation } from "@/portal/server/clients/service";
import { acceptInvitationAction } from "./actions";

export const metadata: Metadata = { title: "Activate your portal" };

/**
 * Showing this page never uses the invitation (email security scanners open links).
 * Activation happens only when the person presses the button (a POST).
 */
export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ failed?: string }> }) {
  const { token } = await params;
  const { failed } = await searchParams;
  const inv = await checkInvitation(token);

  if (inv.state !== "valid") {
    const copy = {
      used: { title: "Already activated", body: "This invitation has been used. Sign in with your email to open your portal." },
      expired: { title: "This invitation has expired", body: "Invitations last 7 days. Ask your Works Beyond contact to send a new one." },
      invalid: { title: "This link is not valid", body: "The invitation may have been replaced by a newer one. Check your latest email or ask your Works Beyond contact." },
    }[inv.state];
    return (
      <AuthFrame eyebrow="Client portal" title={copy.title} intro={copy.body}>
        <Link href="/sign-in" className="btn btn-dark w-full">Go to sign in</Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame eyebrow="Client portal" title={`Welcome, ${inv.name.split(" ")[0]}`} intro={<>Activate the private Works Beyond portal for <strong className="text-ink">{inv.companyName}</strong>. There is no password: each time you sign in, we email a one time code to <strong className="text-ink">{inv.email}</strong>.</>}>
      {failed ? <p role="alert" className="alert alert-error mb-5">We could not activate this invitation. It may have just been used or replaced.</p> : null}
      <form action={acceptInvitationAction}>
        <input type="hidden" name="token" value={token} />
        <SubmitButton className="btn btn-orange w-full" pendingText="Activating">Activate my portal</SubmitButton>
      </form>
    </AuthFrame>
  );
}
