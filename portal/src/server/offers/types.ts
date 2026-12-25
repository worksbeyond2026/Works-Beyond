/** Shared with the UI (no server imports). */
export const proposalSections = [
  ["overview", "Project overview"],
  ["objectives", "Objectives"],
  ["requirements", "Requirements"],
  ["solution", "Proposed solution"],
  ["scope", "Scope of work"],
  ["deliverables", "Deliverables"],
  ["phases", "Phases and milestones"],
  ["timeline", "Estimated timeline"],
  ["assumptions", "Assumptions"],
  ["exclusions", "Exclusions"],
  ["revisions", "Revision policy"],
  ["support", "Support"],
] as const;
export type SectionKey = (typeof proposalSections)[number][0];
export type Sections = Partial<Record<SectionKey, string>>;

export const offerKindLabel = { PROPOSAL: "Proposal", QUOTATION: "Quotation" } as const;
export const offerStatusLabel: Record<string, string> = {
  DRAFT: "Draft", SENT: "Sent", VIEWED: "Viewed", ACCEPTED: "Accepted", REJECTED: "Declined", EXPIRED: "Expired", WITHDRAWN: "Withdrawn", SUPERSEDED: "Replaced",
};
export const billingLabel = { ONE_TIME: "One time", MONTHLY: "Monthly", HOURLY: "Hourly" } as const;
export const taxModeLabel = { NONE: "No tax", GST_INTRA: "GST within the state (CGST + SGST)", GST_INTER: "GST across states (IGST)" } as const;

/** The frozen content of a sent version. Money is stored as strings of paise. */
export type Snapshot = {
  kind: "PROPOSAL" | "QUOTATION";
  reference: string;
  version: number;
  title: string;
  issuedOn: string;
  validUntil: string;
  client: { companyName: string; reference: string; contactName: string | null; gstin: string | null; state: string | null };
  project: { name: string; reference: string } | null;
  company: { name: string; legalName: string | null; gstin: string | null; state: string | null; email: string; phone: string; website: string };
  sections: Sections;
  currency: string;
  lines: { name: string; description: string | null; serviceId: string | null; quantityMilli: number; unitMinor: string; discountBps: number; billingType: "ONE_TIME" | "MONTHLY" | "HOURLY"; optional: boolean; amountMinor: string; discountMinor: string; totalMinor: string }[];
  oneTime: SnapshotTotals;
  monthly: SnapshotTotals;
  hourlyLines: number;
  optionalMinor: string;
  taxMode: "NONE" | "GST_INTRA" | "GST_INTER";
  taxRateBps: number;
  schedule: { label: string; percentBps: number; amountMinor: string }[];
  terms: string | null;
  paymentTerms: string | null;
};
export type SnapshotTotals = { subtotalMinor: string; discountMinor: string; taxableMinor: string; tax: { label: string; rateBps: number; amountMinor: string }[]; taxMinor: string; totalMinor: string };
