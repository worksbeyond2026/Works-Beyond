import { PortalShell } from "@/portal/components/PortalShell";
import { requireClient } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireClient();
  const [client, unread] = await Promise.all([
    db.client.findUnique({ where: { id: me.clientId }, select: { companyName: true } }),
    db.notification.count({ where: { userId: me.userId, readAt: null } }),
  ]);
  return <PortalShell companyName={client?.companyName ?? ""} unread={unread}>{children}</PortalShell>;
}
