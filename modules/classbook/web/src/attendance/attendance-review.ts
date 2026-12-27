import type { AttendanceReviewRead } from "@bod/api-client/types.gen";
import type { AttendanceReviewFilter } from "./api";

import { excuseDecisionStates, excuseRequestStates } from "../excuses/excuse-status";

export function canResolve(row: AttendanceReviewRead) {
  return !!row.can_decide && row.excuse_state !== "pending";
}

export function needsExcuse(row: AttendanceReviewRead) {
  return row.excuse_state === "unresolved" || row.excuse_state === "rejected";
}

export const reviewStates = ["unresolved", "pending", "rejected", "unexcused", "excused"] as const;

export const reviewStatus = {
  unresolved: { key: "attendance.unresolved", tone: "warning" },
  pending: { key: "attendance.pending", tone: excuseRequestStates.open.tone },
  rejected: { key: "attendance.rejected", tone: excuseDecisionStates.rejected.tone },
  unexcused: { key: "attendance.unexcused", tone: "danger" },
  excused: { key: "attendance.excused", tone: excuseDecisionStates.approved.tone },
} as const;

export function matchesReviewFilter(record: AttendanceReviewRead, filter: string) {
  if (filter === "all") return true;
  if (filter === "overdue") return !!record.deadline_passed;
  if (filter === "late_submission") return record.submitted_after_deadline === true;
  if (filter === "reminder_due") return !!record.reminder_due;
  if (filter === "escalation_due") return !!record.escalation_due;
  if (filter === "pending" || filter === "unexcused") return record.excuse_state === filter;
  return needsExcuse(record);
}

export const deadlineFilters = [
  "overdue",
  "late_submission",
  "reminder_due",
  "escalation_due",
] as const;

export function serverReviewFilter(filter: string): AttendanceReviewFilter {
  if (filter === "unresolved") return "awaiting_submission";
  if (deadlineFilters.some((value) => value === filter)) return filter as AttendanceReviewFilter;
  return "all";
}
