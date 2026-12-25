import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { retainerClients, retainerFormOptions } from "@/portal/server/retainers/service";
import { PageHead } from "@/portal/components/ui";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { createRetainerAction } from "../actions";
import { retainerFields } from "../RetainerFields";

export const metadata: Metadata = { title: "New retainer" };

export default async function NewRetainerPage({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  const admin = await requireAdmin();
  const { clientId } = await searchParams;
  const clients = await retainerClients(admin);
  const client = clients.find((c) => c.id === clientId);
  const options = client ? await retainerFormOptions(admin, client.id) : null;
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/retainers" className="hover:text-ink">Retainers</Link> <span aria-hidden>/</span> New</nav>
      <PageHead eyebrow="Billing" title="New retainer" intro="It starts as a draft. Start it when the client has agreed; invoices are drafted each period for you to issue." />
      <section className="card p-6 md:p-8">
        <form action="/admin/retainers/new" className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="grow"><label htmlFor="rc" className="label">Client</label><select id="rc" name="clientId" className="input" defaultValue={client?.id ?? ""}><option value="" disabled>Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.companyName} ({c.reference})</option>)}</select></div>
          <button className="btn btn-light">{client ? "Change client" : "Continue"}</button>
        </form>
        {client && options ? (
          <div className="mt-8 border-t border-line pt-8">
            <SimpleForm idPrefix="rt" action={createRetainerAction} submit="Create draft" columns={2} fields={[{ name: "clientId", label: "", type: "hidden", value: client.id }, ...retainerFields({}, options)]} />
          </div>
        ) : null}
      </section>
    </>
  );
}
