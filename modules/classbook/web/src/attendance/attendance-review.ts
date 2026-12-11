import type { AttendanceReviewRead } from "@bod/api-client/types.gen";

import { excuseDecisionStates, excuseRequestStates } from "../excuses/excuse-status";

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
  if (filter === "pending" || filter === "unexcused") return record.excuse_state === filter;
  return record.excuse_state === "unresolved" || record.excuse_state === "rejected";
}
