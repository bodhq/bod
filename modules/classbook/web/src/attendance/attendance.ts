import type { OwnAttendanceRead } from "@bod/api-client/types.gen";
import type { FieldDefinition, Row } from "@bod/core";

import { i18n as moduleI18n } from "@bod/core";

export interface AttendanceView extends OwnAttendanceRead {
  subject_id?: string | null;
  starts_at: string | null;
  ends_at: string | null;
  subject_name: string;
  group_name: string;
  absence_minutes: number | null;
  excuse_state: "not_required" | "unresolved" | "pending" | "excused" | "unexcused";
  can_request_excuse: boolean;
  pending_request_id?: string;
}

import { addDays, isSchoolDate, today } from "@bod/core";

import { excuseDecisionStates, excuseRequestStates } from "../excuses/excuse-status";

export const excuseStates = {
  not_required: {
    get label() {
      return moduleI18n.t("classbook:copy.noAbsence");
    },
    tone: "neutral",
  },
  unresolved: {
    get label() {
      return moduleI18n.t("classbook:copy.noConfirmedExcuse");
    },
    tone: "warning",
  },
  pending: excuseRequestStates.open,
  excused: excuseDecisionStates.approved,
  unexcused: {
    get label() {
      return moduleI18n.t("classbook:copy.unexcused");
    },
    tone: "danger",
  },
} as const;

export function initialAttendancePeriod() {
  const from = `${today().slice(0, 7)}-01`;
  const next = new Date(`${from}T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { from, to: addDays(next.toISOString().slice(0, 10), -1) };
}

export function attendancePeriodError(from: string, to: string) {
  if (!isSchoolDate(from) || !isSchoolDate(to))
    return moduleI18n.t("classbook:copy.enterTheStartAndEndOfThe");
  return from > to ? moduleI18n.t("classbook:copy.thePeriodMustStartBeforeOrOn") : null;
}

export function attendanceSummary(records: AttendanceView[]) {
  return {
    records: records.length,
    minutes: records.reduce((sum, record) => sum + (record.absence_minutes ?? 0), 0),
    unknownMinutes: records.filter(
      (record) => record.status !== "present" && record.absence_minutes == null,
    ).length,
    pending: records.filter((record) => record.excuse_state === "pending").length,
  };
}

export function attendanceRecordValue(field: FieldDefinition, row: Row) {
  if (field.name !== "is_excused") return undefined;
  return excuseStates[
    row.status === "present"
      ? "not_required"
      : row.is_excused
        ? "excused"
        : row.unexcused_at
          ? "unexcused"
          : "unresolved"
  ];
}
