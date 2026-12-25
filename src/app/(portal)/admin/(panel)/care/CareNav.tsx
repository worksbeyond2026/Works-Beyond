import Link from "next/link";

const ITEMS = [["overview", "/admin/care", "Overview"], ["amc", "/admin/care/amc", "AMC"], ["requests", "/admin/care/requests", "Update requests"], ["renewals", "/admin/renewals", "Renewals"], ["maintenance", "/admin/care/maintenance", "Maintenance log"], ["reports", "/admin/care/reports", "Care reports"], ["export", "/admin/care/export", "Excel export"], ["settings", "/admin/settings/care", "Settings"]] as const;

/** Sub navigation for the client care section. */
export function CareNav({ active }: { active: (typeof ITEMS)[number][0] }) {
  return (
    <nav aria-label="Client care" className="mb-6 flex flex-wrap gap-2">
      {ITEMS.map(([k, href, label]) => <Link key={k} href={href} aria-current={active === k ? "page" : undefined} className={`btn btn-sm ${active === k ? "btn-dark" : "btn-light"}`}>{label}</Link>)}
    </nav>
  );
}
