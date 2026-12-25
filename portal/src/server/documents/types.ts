/** Document types (shared with the UI). Agreements need legal review before use. */
export const documentTypes = [
  "CLIENT_WELCOME", "CLIENT_ONBOARDING", "MEETING_SUMMARY", "PROJECT_REQUIREMENTS", "SERVICE_PROPOSAL", "QUOTATION",
  "STATEMENT_OF_WORK", "SERVICE_AGREEMENT", "NDA", "SLA", "MAINTENANCE_AGREEMENT", "RETAINER_AGREEMENT",
  "SCOPE_CHANGE_REQUEST", "DELIVERABLE_APPROVAL", "INVOICE", "PAYMENT_RECEIPT", "CREDIT_NOTE", "PROJECT_HANDOVER", "PROJECT_COMPLETION",
  "CLIENT_FEEDBACK", "CARE_REPORT", "CUSTOM",
] as const;
export type DocumentTypeValue = (typeof documentTypes)[number];

export const documentTypeLabel: Record<DocumentTypeValue, string> = {
  CLIENT_WELCOME: "Client welcome",
  CLIENT_ONBOARDING: "Client onboarding",
  MEETING_SUMMARY: "Meeting summary",
  PROJECT_REQUIREMENTS: "Project requirements",
  SERVICE_PROPOSAL: "Service proposal",
  QUOTATION: "Quotation",
  STATEMENT_OF_WORK: "Statement of work",
  SERVICE_AGREEMENT: "Service agreement",
  NDA: "Non-disclosure agreement",
  SLA: "Service level agreement",
  MAINTENANCE_AGREEMENT: "Maintenance agreement",
  RETAINER_AGREEMENT: "Monthly retainer agreement",
  SCOPE_CHANGE_REQUEST: "Scope change request",
  DELIVERABLE_APPROVAL: "Deliverable approval",
  INVOICE: "Invoice",
  PAYMENT_RECEIPT: "Payment receipt",
  CREDIT_NOTE: "Credit note",
  PROJECT_HANDOVER: "Project handover",
  PROJECT_COMPLETION: "Project completion",
  CLIENT_FEEDBACK: "Client feedback",
  CARE_REPORT: "Website care report",
  CUSTOM: "Custom document",
};

/** Types whose wording has legal effect: the editor asks for a legal review before they are used. */
export const legalTypes: DocumentTypeValue[] = ["SERVICE_AGREEMENT", "NDA", "SLA", "MAINTENANCE_AGREEMENT", "RETAINER_AGREEMENT", "STATEMENT_OF_WORK"];

/** Variables every template can use, with a description for the editor. */
export const commonVariables: [string, string][] = [
  ["client.name", "Primary contact's name"],
  ["client.company", "Client company name"],
  ["client.reference", "Client reference, e.g. WB-C-0007"],
  ["project.name", "Project name (if linked)"],
  ["project.reference", "Project reference"],
  ["project.dates", "Project start and due dates"],
  ["services", "Services (project services, or those the client asked for)"],
  ["document.reference", "This document's reference"],
  ["document.date", "Issue date"],
  ["company.name", "Works Beyond"],
  ["company.email", "Company email"],
  ["company.phone", "Company phone"],
  ["company.website", "Company website"],
];

export const meetingVariables: [string, string][] = [
  ["meeting.title", "Meeting title"],
  ["meeting.type", "Meeting type, e.g. discovery meeting"],
  ["meeting.date", "Meeting date"],
  ["meeting.time", "Start and end time with time zone"],
  ["meeting.attendees", "Who attended"],
  ["meeting.summary", "Summary paragraph"],
  ["meeting.requirements", "Requirements discussed (list)"],
  ["meeting.deliverables", "Agreed deliverables (list)"],
  ["meeting.decisions", "Decisions (list)"],
  ["meeting.timeline", "Tentative timeline"],
  ["meeting.actions", "Action items (table)"],
  ["meeting.nextSteps", "Next steps"],
];
