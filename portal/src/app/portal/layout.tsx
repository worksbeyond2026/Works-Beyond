import { PortalShell } from "@/components/PortalShell";
import { requireClient } from "@/server/auth/session";
import { db } from "@/server/db";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireClient();
  const client = await db.client.findUnique({ where: { id: me.clientId }, select: { companyName: true } });
  return <PortalShell companyName={client?.companyName ?? ""}>{children}</PortalShell>;
}
