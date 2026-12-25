import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { activeServices } from "@/portal/server/catalogue/service";
import { clientOptions } from "@/portal/server/projects/service";
import { EmptyState, PageHead } from "@/portal/components/ui";
import { ProjectForm } from "../ProjectForm";
import { createProjectAction } from "../actions";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  const admin = await requireAdmin();
  const { clientId } = await searchParams;
  const [clients, services] = await Promise.all([clientOptions(admin), activeServices(admin)]);
  return (
    <>
      <PageHead eyebrow="Projects" title="New project" intro="Projects start as drafts that only you can see. Move one to planning when you are ready to show it to the client." />
      {clients.length ? (
        <ProjectForm mode="create" action={createProjectAction} clients={clients} services={services} values={{ clientId: clients.some((c) => c.id === clientId) ? clientId : undefined }} />
      ) : (
        <div className="card"><EmptyState title="Register a client first" body="Every project belongs to a client." action={<Link href="/admin/clients/new" className="btn btn-dark">Register a client</Link>} /></div>
      )}
    </>
  );
}
