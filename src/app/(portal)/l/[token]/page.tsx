import type { Metadata } from "next";
import { AuthFrame } from "@/portal/components/AuthFrame";
import { AppError } from "@/portal/server/errors";
import { limitByIp } from "@/portal/server/rate-limit";
import { fileSummary, PURPOSES } from "@/portal/server/links/service";
import { viewLink } from "@/portal/server/links/access";
import { AmcView, ChangeView, DeliverableView, InvoiceView, LinkShell, OfferView, OnboardingView, SignView, WHATSAPP } from "./views";

export const metadata: Metadata = { title: { absolute: "Works Beyond" }, robots: { index: false, follow: false }, referrer: "no-referrer" };

const PREVIEWABLE = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf", "video/mp4", "video/webm", "audio/mpeg"]);

function size(bytes: number) {
  return bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const WEBSITE = "https://www.worksbeyond.com";

/** A link that no longer acts: a short, friendly page with a way back to us, never a bare error. */
function Ended({ title, text, note }: { title: string; text: string; note?: string }) {
  return (
    <AuthFrame eyebrow="Works Beyond" title={title} intro={text}>
      <div className="grid gap-3">
        <a href={WEBSITE} className="btn btn-dark w-full">Visit our website</a>
        <a href={WHATSAPP} className="btn btn-light w-full" rel="noopener noreferrer">Message us on WhatsApp</a>
        {note ? <p className="text-center text-xs text-slate">{note}</p> : null}
      </div>
    </AuthFrame>
  );
}

/** What a client sees when they open a link from WhatsApp or email. No account, no sign in. */
export default async function LinkPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }) {
  const [{ token }, { done }] = await Promise.all([params, searchParams]);
  if (!(await limitByIp("link-open", 60, 600))) return <Ended title="Please wait a moment" text="This link was opened too many times in a short while. Try again in a few minutes." />;
  let link;
  try { link = await viewLink(token); } catch (e) {
    if (e instanceof AppError) return <Ended title="This link does not work" text="Please check that you opened the whole link, or message us for a new one." />;
    throw e;
  }
  if (link.state === "cancelled") return <Ended title="This link was replaced" text="We have sent you a newer link, or this one was cancelled. Message us if you need a new one." />;
  if (link.state === "expired") return <Ended title="This link has expired" text="For your security, our links work for a few days only. Message us on WhatsApp and we will send you a fresh one." />;
  // A sent in onboarding form closes for good and shows nothing of the answers. Other steps keep a
  // read only record of what was done (signed, accepted, paid with receipts) until the link expires.
  if (link.state === "done" && link.purpose === "ONBOARDING") return <Ended title="Thank you. Your answers are with us" text="We will review them and email you a PDF copy once they are verified." note="For your privacy, this link is now closed." />;

  const info = PURPOSES[link.purpose];
  if (link.purpose === "FILE") {
    const f = await fileSummary(link.targetId);
    if (!f || f.status !== "READY") return <Ended title="This file is no longer available" text="Ask us and we will share it again." />;
    const base = `/api/links/${token}/file`;
    return (
      <AuthFrame eyebrow={link.client.companyName} title={info.heading} intro={link.contact ? `Hello ${link.contact.name.split(" ")[0]}, here is the file we shared with you.` : "Here is the file we shared with you."}>
        <div className="grid gap-4">
          <div className="rounded-2xl bg-panel p-4">
            <p className="break-all font-semibold">{f.filename}</p>
            <p className="mt-1 text-sm text-slate">{size(f.sizeBytes)}</p>
          </div>
          {PREVIEWABLE.has(f.contentType) ? <a href={`${base}?inline=1`} className="btn btn-light w-full" target="_blank" rel="noopener noreferrer">View</a> : null}
          <a href={base} className="btn btn-dark w-full" rel="noopener noreferrer">Download</a>
          <p className="text-center text-xs text-slate">This link is only for {link.client.companyName}. Please do not forward it.</p>
        </div>
      </AuthFrame>
    );
  }
  // Anything else acts as the contact the link was sent to, on its one record only.
  if (!link.belongs || !link.actor) return <Ended title="This is no longer available" text="Message us and we will send you a new link." />;
  const v = { token, actor: link.actor, targetId: link.targetId, done: done?.slice(0, 20) };
  // Called directly (not as <View />) so a record that has gone away is caught here and explained.
  const render = () => {
    switch (link.purpose) {
      case "OFFER": return OfferView(v);
      case "SIGNATURE": return SignView(v);
      case "AMC": return AmcView(v);
      case "INVOICE": return InvoiceView(v);
      case "DELIVERABLE": return DeliverableView(v);
      case "CHANGE": return ChangeView(v);
      case "ONBOARDING": return OnboardingView(v);
    }
  };
  let body;
  try { body = await render(); } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") return <Ended title="This is no longer available" text="Message us and we will send you a new link." />;
    throw e;
  }
  return <LinkShell company={link.client.companyName}>{body}</LinkShell>;
}
