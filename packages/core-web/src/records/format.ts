import type { RecordValueFormatter, ResourceDefinition, Row } from "./types";

import { i18n as moduleI18n } from "../i18n/runtime";

export const valueLabels: Record<string, string> = {
  get draft() {
    return moduleI18n.t("core:copy.draft");
  },
  get published() {
    return moduleI18n.t("core:copy.published");
  },
  get archived() {
    return moduleI18n.t("core:copy.archived");
  },
  get signed() {
    return moduleI18n.t("core:copy.signed");
  },
  get open() {
    return moduleI18n.t("core:copy.open2");
  },
  get closed() {
    return moduleI18n.t("core:copy.closed");
  },
  get withdrawn() {
    return moduleI18n.t("core:copy.withdrawn");
  },
  get pending() {
    return moduleI18n.t("core:copy.waitingForADecision");
  },
  get approved() {
    return moduleI18n.t("core:copy.approved");
  },
  get rejected() {
    return moduleI18n.t("core:copy.rejected");
  },
  get present() {
    return moduleI18n.t("core:copy.present");
  },
  get absent() {
    return moduleI18n.t("core:copy.absent");
  },
  get late() {
    return moduleI18n.t("core:copy.lateArrival");
  },
  get released_early() {
    return moduleI18n.t("core:copy.earlyDeparture");
  },
  get alphabetical() {
    return moduleI18n.t("core:copy.alphabetically");
  },
  get specialization() {
    return moduleI18n.t("core:copy.bySpecialisation");
  },
  get study_field() {
    return moduleI18n.t("core:copy.byStudyField");
  },
  get manual() {
    return moduleI18n.t("core:copy.manual");
  },
  get generated() {
    return moduleI18n.t("core:copy.generated");
  },
  get class_enrollment() {
    return moduleI18n.t("core:copy.fromClassEnrollment");
  },
  get explicit() {
    return moduleI18n.t("core:copy.explicitMembership");
  },
  get cancelled() {
    return moduleI18n.t("core:copy.cancellation");
  },
  get modified() {
    return moduleI18n.t("core:copy.lessonChange");
  },
  get moved() {
    return moduleI18n.t("core:copy.move");
  },
  get substitution() {
    return moduleI18n.t("core:copy.substitution");
  },
  get teacher() {
    return moduleI18n.t("core:copy.teacher");
  },
  get room() {
    return moduleI18n.t("core:copy.room");
  },
};
export const shortId = (value: unknown) => String(value ?? "").slice(0, 8);

export function rowLabel(row: Row): string {
  return String(
    row.display_name ||
      [row.first_name, row.last_name].filter(Boolean).join(" ") ||
      row.name ||
      row.username ||
      row.code ||
      (typeof row.number === "number"
        ? moduleI18n.t("core:copy.floorNumber", { number: row.number })
        : "") ||
      row.topic ||
      row.reason ||
      (row.start_time ? `${row.position}., ${row.start_time}–${row.end_time}` : "") ||
      row.scheduled_date ||
      row.week_starts_on ||
      row.calendar_date ||
      shortId(row.id),
  );
}

// stejny lidsky nazev v seznamu, detailu i potvrzeni akce
export function recordLabel(resource: ResourceDefinition, row: Row, format: RecordValueFormatter) {
  const primary = resource.readFields.find((field) => field.name === resource.listFields?.[0]);
  return (
    resource.getLabel?.(row) ||
    (primary && row[primary.name] != null
      ? format(primary, row[primary.name], row)
      : rowLabel(row)) ||
    resource.title
  );
}
