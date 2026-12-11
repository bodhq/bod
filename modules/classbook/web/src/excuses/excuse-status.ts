import type { FieldDefinition, Row } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";

export const excuseRequestStates = {
  open: {
    get label() {
      return moduleI18n.t("classbook:copy.pending");
    },
    tone: "warning",
  },
  closed: {
    get label() {
      return moduleI18n.t("classbook:copy.processedRequest");
    },
    tone: "neutral",
  },
  withdrawn: {
    get label() {
      return moduleI18n.t("classbook:copy.withdrawnRequest");
    },
    tone: "neutral",
  },
} as const;
export const excuseDecisionStates = {
  pending: {
    get label() {
      return moduleI18n.t("classbook:copy.waitingForADecision");
    },
    tone: "warning",
  },
  approved: {
    get label() {
      return moduleI18n.t("classbook:copy.excused2");
    },
    tone: "success",
  },
  rejected: {
    get label() {
      return moduleI18n.t("classbook:copy.rejected");
    },
    tone: "danger",
  },
} as const;

export function excuseRequestValue(field: FieldDefinition, row: Row) {
  const status = row.status;
  if (
    field.name !== "status" ||
    (status !== "open" && status !== "closed" && status !== "withdrawn")
  )
    return undefined;
  return excuseRequestStates[status];
}
