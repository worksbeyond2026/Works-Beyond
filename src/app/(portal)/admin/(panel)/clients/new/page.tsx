import type { Metadata } from "next";
import { requireAdmin } from "@/portal/server/auth/session";
import { PageHead } from "@/portal/components/ui";
import { ClientForm } from "../ClientForm";
import { createClientAction } from "../actions";

export const metadata: Metadata = { title: "Register a client" };

export default async function NewClientPage() {
  await requireAdmin();
  return (
    <>
      <PageHead eyebrow="Clients" title="Register a client" intro="A client reference is created automatically. Next you can welcome the primary contact by WhatsApp and email." />
      <ClientForm mode="create" action={createClientAction} />
    </>
  );
}
