import { StatusBadge, formatDate } from "@/portal/components/ui";
import { ConfirmSentButton } from "./MessagePanel";

type Comm = { id: string; channel: string; status: string; toAddress: string; subject: string | null; body: string; automatic: boolean; createdAt: Date; confirmedAt: Date | null; email: { status: string; sentAt: Date | null; lastError: string | null } | null };

const EMAIL_LABEL: Record<string, string> = { QUEUED: "Queued", SENDING: "Sending", SENT: "Sent", DELIVERED: "Delivered", BOUNCED: "Bounced", FAILED: "Failed" };

/** Every reminder sent or opened, with its real status: the email provider's for email, the owner's confirmation for WhatsApp. */
export function CommHistory({ items, back }: { items: Comm[]; back: string }) {
  if (!items.length) return <p className="text-slate">No messages yet.</p>;
  return (
    <ul className="grid gap-2">
      {items.map((c) => (
        <li key={c.id} className="rounded-2xl bg-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold">{c.channel === "EMAIL" ? "Email" : "WhatsApp"} to {c.toAddress}{c.automatic ? " (automatic)" : ""}</span>
            {c.channel === "EMAIL"
              ? <StatusBadge status={c.email?.status ?? "QUEUED"} label={EMAIL_LABEL[c.email?.status ?? "QUEUED"]} />
              : <StatusBadge status={c.status === "CONFIRMED" ? "SENT" : "ON_HOLD"} label={c.status === "CONFIRMED" ? "Sent (you confirmed)" : "Opened, not confirmed"} />}
          </div>
          <p className="mt-1 text-sm text-slate">{formatDate(c.createdAt, true)}{c.confirmedAt ? `, confirmed ${formatDate(c.confirmedAt, true)}` : ""}{c.email?.lastError && c.email.status === "FAILED" ? `. ${c.email.lastError}` : ""}</p>
          {c.subject ? <p className="mt-2 font-medium">{c.subject}</p> : null}
          <details className="mt-1 text-sm"><summary className="cursor-pointer text-ember">Message</summary><p className="mt-2 whitespace-pre-wrap">{c.body}</p></details>
          {c.channel === "WHATSAPP" && c.status === "OPENED" ? <div className="mt-3"><ConfirmSentButton id={c.id} back={back} /></div> : null}
        </li>
      ))}
    </ul>
  );
}
