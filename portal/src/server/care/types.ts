/** Browser safe client care labels, message templates and WhatsApp helpers. */

export const assetKinds = [
  ["WEBSITE", "Website"], ["WEB_APP", "Web application"], ["MOBILE_APP", "Mobile app"], ["SOFTWARE", "Custom software"],
  ["BUSINESS_EMAIL", "Business email"], ["SOCIAL_PROFILE", "Social media profile"], ["ANALYTICS", "Analytics"], ["OTHER", "Other"],
] as const;
export const assetKindLabel = Object.fromEntries(assetKinds) as Record<string, string>;

export const serviceKinds = [
  ["DOMAIN", "Domain"], ["HOSTING", "Hosting"], ["SSL", "SSL certificate"], ["BUSINESS_EMAIL", "Business email"], ["SOFTWARE", "Software subscription"], ["OTHER", "Other service"],
] as const;
export const serviceKindLabel = Object.fromEntries(serviceKinds) as Record<string, string>;

export const renewalCategoryLabel: Record<string, string> = { ...serviceKindLabel, AMC: "Annual maintenance (AMC)" };

export const responsibilityLabel: Record<string, string> = { CLIENT: "Client renews it", WORKS_BEYOND: "Works Beyond renews it" };
export const autoRenewLabel: Record<string, string> = { UNKNOWN: "Not verified", ON: "On (verified)", OFF: "Off (verified)" };
export const serviceStatusLabel: Record<string, string> = { ACTIVE: "Active", EXPIRED: "Expired", CANCELLED: "Cancelled", TRANSFERRED_OUT: "Moved away" };

export const healthLabel: Record<string, string> = { UNKNOWN: "Status unknown", AVAILABLE: "Website available", UNAVAILABLE: "Website unavailable", CHECK_FAILED: "Check failed", NEEDS_VERIFICATION: "Verification required" };
export const healthTone: Record<string, string> = { UNKNOWN: "DRAFT", AVAILABLE: "ACTIVE", UNAVAILABLE: "CANCELLED", CHECK_FAILED: "ON_HOLD", NEEDS_VERIFICATION: "ON_HOLD" };
export const checkResultLabel: Record<string, string> = { AVAILABLE: "Available", UNAVAILABLE: "Unavailable", CHECK_FAILED: "Check failed", REFUSED: "Not checked (address refused)" };

export const renewalStatusLabel: Record<string, string> = { UPCOMING: "Upcoming", INVOICED: "Invoiced", PAID: "Paid, renewal to confirm", COMPLETED: "Renewed", LAPSED: "Lapsed", CANCELLED: "Not renewing" };
export const renewalStatusTone: Record<string, string> = { UPCOMING: "SENT", INVOICED: "SENT", PAID: "ON_HOLD", COMPLETED: "ACTIVE", LAPSED: "CANCELLED", CANCELLED: "DRAFT" };

export const amcStatusLabel: Record<string, string> = {
  DRAFT: "Draft", AWAITING_ACTIVATION: "Awaiting activation", ACTIVE: "Active", RENEWAL_UPCOMING: "Renewal upcoming",
  RENEWAL_DUE: "Renewal due", PAYMENT_OVERDUE: "Payment overdue", EXPIRED: "Expired", CANCELLED: "Cancelled",
};
export const amcStatusTone: Record<string, string> = {
  DRAFT: "DRAFT", AWAITING_ACTIVATION: "SENT", ACTIVE: "ACTIVE", RENEWAL_UPCOMING: "SENT", RENEWAL_DUE: "ON_HOLD", PAYMENT_OVERDUE: "CANCELLED", EXPIRED: "CANCELLED", CANCELLED: "DRAFT",
};

export const requestStatusLabel: Record<string, string> = {
  SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", NEEDS_INFO: "Waiting for your information", ACCEPTED: "Accepted",
  AWAITING_QUOTE_APPROVAL: "Quotation to approve", AWAITING_PAYMENT: "Awaiting payment", IN_PROGRESS: "In progress",
  READY_FOR_REVIEW: "Ready for your review", COMPLETED: "Completed", REJECTED: "Not taken on", CANCELLED: "Cancelled",
};
export const requestStatusTone: Record<string, string> = {
  SUBMITTED: "SENT", UNDER_REVIEW: "SENT", NEEDS_INFO: "ON_HOLD", ACCEPTED: "ACTIVE", AWAITING_QUOTE_APPROVAL: "ON_HOLD", AWAITING_PAYMENT: "ON_HOLD",
  IN_PROGRESS: "IN_PROGRESS", READY_FOR_REVIEW: "ON_HOLD", COMPLETED: "COMPLETED", REJECTED: "CANCELLED", CANCELLED: "DRAFT",
};
export const OPEN_REQUEST = ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFO", "ACCEPTED", "AWAITING_QUOTE_APPROVAL", "AWAITING_PAYMENT", "IN_PROGRESS", "READY_FOR_REVIEW"] as const;
export const classLabel: Record<string, string> = { MINOR: "Minor update", MAJOR: "Major update (quoted separately)", INCLUDED: "Included work (warranty or maintenance)" };
export const priorityLabel: Record<string, string> = { LOW: "Low", NORMAL: "Normal", HIGH: "High" };

export const activityCategories = [
  ["availability", "Website availability"], ["health", "Health check"], ["links", "Broken links"], ["forms", "Contact form"],
  ["ssl", "SSL certificate"], ["domain", "Domain"], ["hosting", "Hosting"], ["security", "Security and dependencies"],
  ["backup", "Backup status"], ["performance", "Performance"], ["mobile", "Mobile responsiveness"], ["content", "Content update"],
  ["support", "Support"], ["other", "Other"],
] as const;
export const activityCategoryLabel = Object.fromEntries(activityCategories) as Record<string, string>;
export const activityStatusLabel: Record<string, string> = { DONE: "Done", ISSUE_FOUND: "Issue found", FOLLOW_UP: "Needs follow up" };

export const reportKinds = [["MONTHLY", "Monthly"], ["QUARTERLY", "Quarterly"], ["ANNUAL", "Annual"], ["RENEWAL", "AMC renewal summary"]] as const;
export const reportKindLabel = Object.fromEntries(reportKinds) as Record<string, string>;

/** The menu of coverage the owner can offer. Only tick what can really be delivered for the site. */
export const STANDARD_INCLUSIONS = [
  "Website availability monitoring (periodic checks)",
  "Basic website health checks",
  "Broken link checks",
  "Contact form checks",
  "SSL certificate monitoring",
  "Domain renewal reminders",
  "Hosting renewal reminders",
  "Basic technical maintenance",
  "Routine security and dependency reviews",
  "Applicable minor security updates",
  "Backup status monitoring",
  "Website performance checks",
  "Mobile responsiveness checks",
  "Basic functionality checks",
  "Limited content updates (within the yearly allowance)",
  "Help with website related technical issues",
  "Domain and hosting coordination",
  "Maintenance activity reports",
  "Support by email, WhatsApp and the portal",
];
export const STANDARD_EXCLUSIONS = [
  "Domain registration and renewal fees",
  "Hosting fees and other third party charges",
  "New pages, new features or redesigns (quoted separately)",
  "Guaranteed uptime or guaranteed security",
  "Recovery from problems caused by changes made by others",
];
export const DEFAULT_MINOR_DEFINITION =
  "One minor update is a change to existing content within the current layout that takes up to about one hour, for example new contact details, replacing images or banners, or editing text on existing pages. Several small related changes sent together count as one. New pages, features, integrations or redesigns are major updates and are quoted separately. Fixes for problems Works Beyond is already responsible for are never counted.";

/* ─── Message templates ───────────────────────────────────────────────────── */

export type TemplateKey = "domain" | "hosting" | "ssl" | "email" | "software" | "amc" | "invoice" | "request";
export type MessageTemplate = { subject: string; body: string; whatsapp: string };

export const TEMPLATE_VARIABLES = ["client_name", "company_name", "asset", "renewal_date", "due_date", "amount", "portal_link"] as const;

export const DEFAULT_TEMPLATES: Record<TemplateKey, MessageTemplate> = {
  domain: {
    subject: "Upcoming domain renewal: {asset}",
    body: "We wanted to let you know that your domain, {asset}, is scheduled for renewal on {renewal_date}.\n\nTo keep your website running without interruption, we recommend completing the renewal by {due_date}.\n\nWorks Beyond will coordinate the renewal as agreed. You can review the renewal details in your client portal.\n\nThank you for trusting Works Beyond.",
    whatsapp: "Hi {client_name},\n\nThis is a friendly reminder from Works Beyond. Your domain, {asset}, is due for renewal on {renewal_date}.\n\nWe recommend completing the renewal by {due_date} to avoid any interruption to your website. Please let us know if you need any help; we will coordinate the renewal as agreed.\n\nThank you,\nWorks Beyond",
  },
  hosting: {
    subject: "Upcoming hosting renewal: {asset}",
    body: "Your hosting for {asset} is scheduled for renewal on {renewal_date}.\n\nTo keep your website online, we recommend completing the renewal by {due_date}. The renewal amount is {amount}.\n\nYou can review the details in your client portal.\n\nThank you for trusting Works Beyond.",
    whatsapp: "Hi {client_name},\n\nA reminder from Works Beyond: the hosting for {asset} is due for renewal on {renewal_date}. The amount is {amount}.\n\nPlease complete it by {due_date} so your website stays online. We are happy to help.\n\nThank you,\nWorks Beyond",
  },
  ssl: {
    subject: "SSL certificate renewal: {asset}",
    body: "The SSL certificate for {asset} needs renewing by {renewal_date}. Without it, visitors may see a security warning.\n\nYou can review the details in your client portal.\n\nThank you for trusting Works Beyond.",
    whatsapp: "Hi {client_name},\n\nA reminder from Works Beyond: the SSL certificate for {asset} needs renewing by {renewal_date}, so visitors do not see a security warning.\n\nThank you,\nWorks Beyond",
  },
  email: {
    subject: "Business email renewal: {asset}",
    body: "Your business email service, {asset}, is scheduled for renewal on {renewal_date}. The renewal amount is {amount}.\n\nPlease complete the renewal by {due_date} to keep your mailboxes working.\n\nThank you for trusting Works Beyond.",
    whatsapp: "Hi {client_name},\n\nA reminder from Works Beyond: your business email, {asset}, renews on {renewal_date}. The amount is {amount}. Please complete it by {due_date} to keep your mailboxes working.\n\nThank you,\nWorks Beyond",
  },
  software: {
    subject: "Subscription renewal: {asset}",
    body: "Your subscription, {asset}, is scheduled for renewal on {renewal_date}. The renewal amount is {amount}.\n\nYou can review the details in your client portal.\n\nThank you for trusting Works Beyond.",
    whatsapp: "Hi {client_name},\n\nA reminder from Works Beyond: {asset} renews on {renewal_date}. The amount is {amount}.\n\nThank you,\nWorks Beyond",
  },
  amc: {
    subject: "Annual website maintenance renewal: {company_name}",
    body: "Your annual website maintenance service is scheduled for renewal on {renewal_date}.\n\nYou can see every maintenance activity we recorded this year, your covered services and your renewal invoice in your client portal.\n\nThe renewal amount for the next maintenance year is {amount}.\n\nWe look forward to continuing to take care of your website. Thank you for your continued trust in Works Beyond.",
    whatsapp: "Hi {client_name},\n\nYour annual website maintenance service is due for renewal on {renewal_date}. The renewal amount is {amount}.\n\nYour AMC includes the agreed ongoing maintenance, technical support, renewal monitoring and complimentary minor website updates. You can see your maintenance history and renewal invoice in your client portal: {portal_link}\n\nThank you for your continued trust in Works Beyond.",
  },
  invoice: {
    subject: "Invoice to pay: {asset}",
    body: "A friendly reminder that invoice {asset} for {amount} is due on {due_date}.\n\nYou can pay online or see the bank details in your client portal.\n\nThank you.",
    whatsapp: "Hi {client_name},\n\nA friendly reminder from Works Beyond that invoice {asset} for {amount} is due on {due_date}. You can pay in your client portal: {portal_link}\n\nThank you,\nWorks Beyond",
  },
  request: {
    subject: "Your website update request: {asset}",
    body: "An update on your website change request {asset}.\n\nYou can see the details in your client portal.",
    whatsapp: "Hi {client_name},\n\nAn update from Works Beyond on your website change request {asset}. You can see the details in your client portal: {portal_link}\n\nThank you,\nWorks Beyond",
  },
};

export const templateKeyLabel: Record<TemplateKey, string> = {
  domain: "Domain renewal", hosting: "Hosting renewal", ssl: "SSL renewal", email: "Business email renewal", software: "Subscription renewal",
  amc: "AMC renewal", invoice: "Pending invoice", request: "Update request",
};
export const templateForCategory = (c: string): TemplateKey =>
  (({ DOMAIN: "domain", HOSTING: "hosting", SSL: "ssl", BUSINESS_EMAIL: "email", SOFTWARE: "software", OTHER: "software", AMC: "amc" }) as Record<string, TemplateKey>)[c] ?? "software";

/** Fills {variables}. Unknown names are left visible so a mistake is noticed in the preview. */
export const fillTemplate = (t: string, vars: Partial<Record<(typeof TEMPLATE_VARIABLES)[number], string>>) =>
  t.replace(/\{([a-z_]+)\}/g, (m, k: string) => (vars as Record<string, string | undefined>)[k] ?? m);

/* ─── WhatsApp click to chat ──────────────────────────────────────────────── */

/** Digits in international format, or null. Ten digit Indian mobiles get the 91 prefix. */
export function whatsappNumber(raw: string | null | undefined, country = "IN"): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (country === "IN" && d.startsWith("0") && d.length === 11) d = `91${d.slice(1)}`;
  else if (country === "IN" && d.length === 10) d = `91${d}`;
  d = d.replace(/\D/g, "");
  if (d.length < 8 || d.length > 15 || d.startsWith("0")) return null;
  if (d.startsWith("91") && d.length === 12 && !/^[6-9]/.test(d.slice(2))) return null;
  return d;
}
export const whatsappLink = (number: string, text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
