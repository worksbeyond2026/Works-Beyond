import { AdminShell } from "@/portal/components/AdminShell";
import { requireAdmin } from "@/portal/server/auth/session";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return <AdminShell userId={admin.userId} name={admin.name}>{children}</AdminShell>;
}
