import { excuseDecisionStates, excuseRequestStates } from "../excuses/excuse-status";

export const reviewStates = ["unresolved", "pending", "rejected", "unexcused", "excused"] as const;

export const reviewStatus = {
  unresolved: { key: "attendance.unresolved", tone: "warning" },
  pending: { key: "attendance.pending", tone: excuseRequestStates.open.tone },
  rejected: { key: "attendance.rejected", tone: excuseDecisionStates.rejected.tone },
  unexcused: { key: "attendance.unexcused", tone: "danger" },
  excused: { key: "attendance.excused", tone: excuseDecisionStates.approved.tone },
} as const;
