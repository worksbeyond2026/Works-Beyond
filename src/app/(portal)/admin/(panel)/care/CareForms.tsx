import type { FieldDef } from "@/portal/components/delivery/Forms";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { activityCategories, assetKinds, serviceKinds } from "@/portal/server/care/types";
import { moneyInput } from "@/portal/server/money";
import { dateInput } from "@/portal/server/validation";
import { recordActivityAction } from "./actions";

type Asset = { kind?: string; name?: string; url?: string | null; projectId?: string | null; description?: string | null; launchedOn?: Date | null; techStack?: string | null; repository?: string | null; deploymentPlatform?: string | null; deploymentStatus?: string | null; productionRef?: string | null; lastMaintenanceOn?: Date | null; lastBackupOn?: Date | null; lastUpdateOn?: Date | null; supportStatus?: string | null; monitor?: boolean; internalNotes?: string | null; version?: number };

export function assetFields(projects: { id: string; name: string }[], a: Asset = {}): FieldDef[] {
  const today = dateInput(new Date());
  return [
    { name: "kind", label: "What it is", type: "select", value: a.kind ?? "WEBSITE", options: assetKinds },
    { name: "name", label: "Name", value: a.name ?? "", required: true, maxLength: 120, placeholder: "Main website" },
    { name: "url", label: "Live address", type: "url", value: a.url ?? "", placeholder: "https://", wide: true },
    { name: "projectId", label: "Built in project", type: "select", value: a.projectId ?? "", options: [["", "None"], ...projects.map((p) => [p.id, p.name] as const)] },
    { name: "launchedOn", label: "Launched", type: "date", value: dateInput(a.launchedOn), max: today },
    { name: "techStack", label: "Technology", value: a.techStack ?? "", maxLength: 200, placeholder: "Next.js, WordPress" },
    { name: "deploymentPlatform", label: "Hosted on", value: a.deploymentPlatform ?? "", maxLength: 120, placeholder: "Vercel, Hostinger" },
    { name: "deploymentStatus", label: "Deployment status", value: a.deploymentStatus ?? "", maxLength: 120, placeholder: "Live" },
    { name: "repository", label: "Repository (address only)", value: a.repository ?? "", maxLength: 300 },
    { name: "productionRef", label: "Production reference", value: a.productionRef ?? "", maxLength: 200, hint: "A project or site name, never a password or key." },
    { name: "supportStatus", label: "Support status", value: a.supportStatus ?? "", maxLength: 120, placeholder: "Under AMC, Warranty until March" },
    { name: "lastMaintenanceOn", label: "Last maintenance", type: "date", value: dateInput(a.lastMaintenanceOn), max: today },
    { name: "lastBackupOn", label: "Last backup", type: "date", value: dateInput(a.lastBackupOn), max: today },
    { name: "lastUpdateOn", label: "Last update", type: "date", value: dateInput(a.lastUpdateOn), max: today },
    { name: "description", label: "Description", type: "textarea", rows: 2, value: a.description ?? "", maxLength: 1000 },
    { name: "internalNotes", label: "Internal notes (never shown to the client)", type: "textarea", rows: 2, value: a.internalNotes ?? "", maxLength: 4000, hint: "No passwords, recovery codes or keys. Keep those in a password manager." },
    { name: "monitor", label: "Check this website is reachable every few hours (websites and web apps only)", type: "checkbox", value: a.monitor ? "on" : "" },
    ...(a.version !== undefined ? [{ name: "version", label: "", type: "hidden", value: String(a.version) } as FieldDef] : []),
  ];
}

type Service = { kind?: string; name?: string; assetId?: string | null; provider?: string | null; accountRef?: string | null; plan?: string | null; registeredOwner?: string | null; startedOn?: Date | null; expiresOn?: Date | null; termMonths?: number | null; estimatedMinor?: bigint | null; responsibility?: string; wbMayRenew?: boolean; autoRenew?: string; manageUrl?: string | null; nameservers?: string[]; dnsProvider?: string | null; status?: string; verificationSource?: string | null; internalNotes?: string | null; version?: number };

export function serviceFields(assets: { id: string; name: string }[], s: Service = {}): FieldDef[] {
  return [
    { name: "kind", label: "Type", type: "select", value: s.kind ?? "DOMAIN", options: serviceKinds },
    { name: "name", label: "Name or domain", value: s.name ?? "", required: true, maxLength: 200, placeholder: "example.com" },
    { name: "assetId", label: "For website or asset", type: "select", value: s.assetId ?? "", options: [["", "None"], ...assets.map((a) => [a.id, a.name] as const)] },
    { name: "provider", label: "Provider or registrar", value: s.provider ?? "", maxLength: 120, placeholder: "GoDaddy, Hostinger" },
    { name: "plan", label: "Plan", value: s.plan ?? "", maxLength: 120 },
    { name: "accountRef", label: "Account or order reference", value: s.accountRef ?? "", maxLength: 120, hint: "An account name or order number, never a password." },
    { name: "registeredOwner", label: "Registered owner", value: s.registeredOwner ?? "", maxLength: 200 },
    { name: "startedOn", label: "Started or registered", type: "date", value: dateInput(s.startedOn) },
    { name: "expiresOn", label: "Expires or renews", type: "date", value: dateInput(s.expiresOn), hint: "From the provider. Reminders use this date." },
    { name: "termMonths", label: "Renewal term (months)", value: s.termMonths ? String(s.termMonths) : "12" },
    { name: "estimated", label: "Estimated renewal cost (₹)", value: s.estimatedMinor ? moneyInput(s.estimatedMinor) : "" },
    { name: "responsibility", label: "Who renews it", type: "select", value: s.responsibility ?? "CLIENT", options: [["CLIENT", "The client renews it"], ["WORKS_BEYOND", "Works Beyond renews it (we invoice)"]] },
    { name: "autoRenew", label: "Auto renew at the provider", type: "select", value: s.autoRenew ?? "UNKNOWN", options: [["UNKNOWN", "Not verified"], ["ON", "On, verified"], ["OFF", "Off, verified"]] },
    { name: "status", label: "Status", type: "select", value: s.status ?? "ACTIVE", options: [["ACTIVE", "Active"], ["EXPIRED", "Expired"], ["CANCELLED", "Cancelled"], ["TRANSFERRED_OUT", "Moved to another provider"]] },
    { name: "manageUrl", label: "Provider dashboard address", type: "url", value: s.manageUrl ?? "", placeholder: "https://", wide: true },
    { name: "nameservers", label: "Nameservers", value: (s.nameservers ?? []).join(" "), maxLength: 600, hint: "Separated by spaces." },
    { name: "dnsProvider", label: "DNS provider", value: s.dnsProvider ?? "", maxLength: 120 },
    { name: "verificationSource", label: "Dates verified from", value: s.verificationSource ?? "", maxLength: 200, placeholder: "Registrar dashboard" },
    { name: "internalNotes", label: "Internal notes", type: "textarea", rows: 2, value: s.internalNotes ?? "", maxLength: 4000, hint: "No passwords, transfer codes or recovery codes." },
    { name: "wbMayRenew", label: "The client has authorised Works Beyond to renew this on their behalf", type: "checkbox", value: s.wbMayRenew ? "on" : "" },
    ...(s.version !== undefined ? [{ name: "version", label: "", type: "hidden", value: String(s.version) } as FieldDef] : []),
  ];
}

/** Records real maintenance work. The owner ticks that it was actually done. */
export function ActivityForm({ clientId, assets, back, assetId }: { clientId: string; assets: { id: string; name: string }[]; back: string; assetId?: string }) {
  const today = dateInput(new Date());
  return (
    <SimpleForm idPrefix="act" action={recordActivityAction.bind(null, clientId, back)} submit="Record work" columns={2}
      fields={[
        ...(assetId ? [{ name: "assetId", label: "", type: "hidden", value: assetId } as FieldDef] : [{ name: "assetId", label: "Website or asset", type: "select", value: assets[0]?.id ?? "", options: [["", "None"], ...assets.map((a) => [a.id, a.name] as const)] } as FieldDef]),
        { name: "performedOn", label: "Done on", type: "date", value: today, max: today },
        { name: "category", label: "Area", type: "select", value: "health", options: activityCategories },
        { name: "status", label: "Result", type: "select", value: "DONE", options: [["DONE", "Done"], ["ISSUE_FOUND", "Issue found"], ["FOLLOW_UP", "Needs follow up"]] },
        { name: "title", label: "What was done", required: true, maxLength: 200, wide: true, placeholder: "Checked contact form delivery" },
        { name: "found", label: "What you found", type: "textarea", rows: 2, maxLength: 2000 },
        { name: "action", label: "What you did", type: "textarea", rows: 2, maxLength: 2000 },
        { name: "outcome", label: "Outcome", maxLength: 1000 },
        { name: "nextAction", label: "Next step", maxLength: 500 },
        { name: "clientVisible", label: "Show this to the client in their portal and care reports", type: "checkbox", value: "on" },
        { name: "confirm", label: "I confirm this work was actually performed", type: "checkbox" },
      ]}
      extra={<FileUploader purpose="care" targetId={clientId} maxMb={25} mode="attach" label="Attach evidence (optional)" />} />
  );
}
