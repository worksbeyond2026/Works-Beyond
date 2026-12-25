import { AdminShell } from "@/components/AdminShell";
import { requireAdmin } from "@/server/auth/session";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return <AdminShell userId={admin.userId} name={admin.name}>{children}</AdminShell>;
}
