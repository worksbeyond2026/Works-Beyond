import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnInvoices } from "@/portal/server/billing/service";
import { balanceOf, invoiceState, invoiceStateLabel, invoiceStateTone } from "@/portal/server/billing/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Invoices" };

export default async function PortalInvoices() {
  const me = await requireClient();
  const { rows, outstandingMinor, today } = await listOwnInvoices(me);
  const overdue = rows.filter((r) => invoiceState(r, today) === "OVERDUE").length;
  return (
    <>
      <p className="eyebrow">Billing</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Invoices and payments</h1>
      <p className="mt-2 text-slate">{outstandingMinor > 0n ? `${formatMoney(outstandingMinor)} outstanding${overdue ? `, ${overdue} overdue` : ""}.` : "Nothing outstanding. Thank you."}</p>
      {rows.length ? (
        <ul className="mt-8 grid gap-3">
          {rows.map((r) => {
            const st = invoiceState(r, today);
            const bal = balanceOf(r);
            return (
              <li key={r.id}>
                <Link href={`/portal/invoices/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-6">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate">Invoice {r.number}</span>
                    <span className="mt-1 block break-words text-lg font-semibold">{r.title}</span>
                    <span className="block text-sm text-slate">Issued {r.issueDate ? formatDate(r.issueDate) : ""} · due {formatDate(r.dueDate)}</span>
                  </span>
                  <span className="sm:text-right"><span className="block text-lg font-semibold">{formatMoney(r.totalMinor, r.currency)}</span>{(st === "UNPAID" || st === "PARTIAL" || st === "OVERDUE") ? <span className="block text-sm text-slate">{formatMoney(bal, r.currency)} to pay</span> : null}</span>
                  <span className="sm:justify-self-end">{st === "OVERDUE" || st === "UNPAID" || st === "PARTIAL" ? <span className={`badge ${st === "OVERDUE" ? "bg-[#fff1f0] text-danger" : "bg-orange text-white"}`}>{st === "OVERDUE" ? "Overdue" : "Pay"}</span> : <StatusBadge status={invoiceStateTone[st]} label={invoiceStateLabel[st]} />}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card mt-8"><EmptyState title="No invoices yet" body="Invoices we issue appear here. You can download them, pay online or tell us about a bank transfer, and download receipts." /></div>
      )}
    </>
  );
}
