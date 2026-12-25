/**
 * Project lifecycle. Shared by the server (authoritative) and the UI (to show only valid moves).
 *
 *   DRAFT ─▶ PLANNING ─▶ IN_PROGRESS ⇄ IN_REVIEW ─▶ COMPLETED
 *                │             │            │            │
 *                └──▶ ON_HOLD ◀┘◀───────────┘   (reopen) ┘
 *   any open status ─▶ CANCELLED (final)
 */
export const projectStatuses = ["DRAFT", "PLANNING", "IN_PROGRESS", "IN_REVIEW", "ON_HOLD", "COMPLETED", "CANCELLED"] as const;
export type ProjectStatusValue = (typeof projectStatuses)[number];

export const projectTransitions: Record<ProjectStatusValue, ProjectStatusValue[]> = {
  DRAFT: ["PLANNING", "CANCELLED"],
  PLANNING: ["IN_PROGRESS", "ON_HOLD", "CANCELLED"],
  IN_PROGRESS: ["IN_REVIEW", "ON_HOLD", "CANCELLED"],
  IN_REVIEW: ["IN_PROGRESS", "COMPLETED", "ON_HOLD"],
  ON_HOLD: ["PLANNING", "IN_PROGRESS", "CANCELLED"],
  COMPLETED: ["IN_PROGRESS"],
  CANCELLED: [],
};

/** Statuses a client can see. Drafts are internal until the admin moves them to planning. */
export const clientVisibleStatuses: ProjectStatusValue[] = ["PLANNING", "IN_PROGRESS", "IN_REVIEW", "ON_HOLD", "COMPLETED", "CANCELLED"];

export const projectStatusLabel: Record<ProjectStatusValue, string> = {
  DRAFT: "Draft",
  PLANNING: "Planning",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  ON_HOLD: "On hold",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

/** Share of milestones done, 0 to 100. A project with no milestones reports null (no fake progress). */
export function progressOf(milestones: { status: string }[]) {
  if (!milestones.length) return null;
  return Math.round((milestones.filter((m) => m.status === "DONE").length / milestones.length) * 100);
}
