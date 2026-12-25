/** Labels and tones for deliverables, change requests, support and retainers. Safe for the browser. */
export const deliverableKinds = [
  ["DOCUMENT", "Document"], ["DESIGN", "Design files"], ["IMAGE", "Images"], ["VIDEO", "Video"], ["PREVIEW_LINK", "Website preview"],
  ["ASSET", "Project assets"], ["FINAL_FILES", "Final files"], ["SOURCE", "Source files"],
] as const;
export const deliverableKindLabel: Record<string, string> = Object.fromEntries(deliverableKinds);

export const deliverableStatusLabel: Record<string, string> = { DRAFT: "Draft", IN_REVIEW: "Waiting for review", CHANGES_REQUESTED: "Changes requested", APPROVED: "Approved", REJECTED: "Not accepted", DELIVERED: "Delivered" };
export const deliverableStatusTone: Record<string, string> = { DRAFT: "DRAFT", IN_REVIEW: "ONBOARDING", CHANGES_REQUESTED: "IN_REVIEW", APPROVED: "COMPLETED", REJECTED: "FAILED", DELIVERED: "DONE" };
export const versionStatusLabel: Record<string, string> = { DRAFT: "Draft", IN_REVIEW: "In review", CHANGES_REQUESTED: "Changes requested", APPROVED: "Approved", REJECTED: "Not accepted", SUPERSEDED: "Replaced by a newer version" };

export const changeStatusLabel: Record<string, string> = { DRAFT: "Draft", SENT: "Waiting for approval", ACCEPTED: "Approved", DECLINED: "Declined", WITHDRAWN: "Withdrawn" };
export const changeStatusTone: Record<string, string> = { DRAFT: "DRAFT", SENT: "ONBOARDING", ACCEPTED: "COMPLETED", DECLINED: "FAILED", WITHDRAWN: "CANCELLED" };

export const supportCategories = [["QUESTION", "Question about the project"], ["SUPPORT", "Support request"], ["ISSUE", "Something is not working"], ["CLARIFICATION", "Clarification"], ["OTHER", "Something else"]] as const;
export const supportCategoryLabel: Record<string, string> = Object.fromEntries(supportCategories);
export const supportStatusLabel: Record<string, string> = { OPEN: "Open", WAITING_ON_CLIENT: "Waiting for your reply", RESOLVED: "Resolved", CLOSED: "Closed" };
export const supportStatusAdminLabel: Record<string, string> = { ...supportStatusLabel, WAITING_ON_CLIENT: "Waiting on client" };
export const supportStatusTone: Record<string, string> = { OPEN: "ONBOARDING", WAITING_ON_CLIENT: "SENDING", RESOLVED: "COMPLETED", CLOSED: "CANCELLED" };

export const retainerServices = [
  ["video-editing", "Monthly video editing"], ["website-maintenance", "Website maintenance"], ["branding", "Branding support"], ["graphic-design", "Graphic design support"],
  ["digital-marketing", "Digital marketing support"], ["software-maintenance", "Custom software maintenance"], ["other", "Other agreed service"],
] as const;
export const retainerServiceLabel: Record<string, string> = Object.fromEntries(retainerServices);
export const frequencyLabel: Record<string, string> = { MONTHLY: "Monthly", QUARTERLY: "Every 3 months", YEARLY: "Yearly" };
export const frequencyMonths: Record<string, number> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };
export const retainerStatusLabel: Record<string, string> = { DRAFT: "Draft", ACTIVE: "Active", PAUSED: "Paused", CANCELLED: "Cancelled", EXPIRED: "Ended" };
export const retainerStatusTone: Record<string, string> = { DRAFT: "DRAFT", ACTIVE: "COMPLETED", PAUSED: "ON_HOLD", CANCELLED: "CANCELLED", EXPIRED: "ARCHIVED" };

export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB` : `${(n / 1024 ** 3).toFixed(1)} GB`);
