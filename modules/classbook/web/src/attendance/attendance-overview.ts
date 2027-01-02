import type { AttendanceView } from "./attendance";

import { formatLocale, i18n as moduleI18n, schoolDay, standaloneLabel } from "@bod/core";

export type AttendanceGrouping = "subjects" | "days";

/** Percentages measure time, including partial absence, across all recorded attendance. */
export function summarizeAttendance(records: AttendanceView[]) {
  let lessonMinutes = 0;
  let missedMinutes = 0;
  let unknown = 0;
  for (const record of records) {
    const duration =
      record.starts_at && record.ends_at
        ? (Date.parse(record.ends_at) - Date.parse(record.starts_at)) / 60000
        : Number.NaN;
    const missed = record.status === "present" ? 0 : record.absence_minutes;
    const validDuration = Number.isFinite(duration) && duration > 0;
    const validMissed = missed != null && Number.isFinite(missed) && missed >= 0;
    if (validDuration) lessonMinutes += duration;
    if (validMissed) missedMinutes += missed;
    if (!validDuration || !validMissed || missed > duration) unknown += 1;
  }
  return {
    total: records.length,
    present: records.filter((record) => record.status === "present").length,
    absent: records.filter((record) => record.status === "absent").length,
    late: records.filter((record) => record.status === "late").length,
    early: records.filter((record) => record.status === "released_early").length,
    excused: records.filter((record) => record.status !== "present" && record.is_excused).length,
    unexcused: records.filter((record) => !!record.unexcused_at).length,
    pending: records.filter((record) => record.excuse_state === "pending").length,
    unresolved: records.filter((record) => record.excuse_state === "unresolved").length,
    lessonMinutes,
    missedMinutes,
    unknown,
    percent:
      records.length && !unknown && lessonMinutes > 0
        ? (missedMinutes / lessonMinutes) * 100
        : null,
  };
}

export interface AttendanceOverviewGroup {
  id: string;
  label: string;
  date?: string;
  records: AttendanceView[];
  summary: ReturnType<typeof summarizeAttendance>;
}

export function groupAttendance(
  records: AttendanceView[],
  grouping: AttendanceGrouping,
): AttendanceOverviewGroup[] {
  const groups = new Map<
    string,
    { id: string; label: string; date?: string; records: AttendanceView[] }
  >();
  for (const record of records) {
    const day =
      record.starts_at && Number.isFinite(Date.parse(record.starts_at))
        ? schoolDay(record.starts_at)
        : undefined;
    const id =
      grouping === "subjects"
        ? (record.subject_id ?? `name:${record.subject_name}`)
        : (day ?? "unknown");
    let group = groups.get(id);
    if (!group) {
      group = {
        id,
        label:
          grouping === "subjects"
            ? record.subject_name
            : day
              ? standaloneLabel(
                  new Date(`${day}T12:00:00Z`).toLocaleDateString(
                    formatLocale(moduleI18n.language),
                    {
                      timeZone: "UTC",
                      weekday: "long",
                    },
                  ),
                  moduleI18n.language,
                )
              : moduleI18n.t("classbook:copy.dateNotProvided"),
        date: grouping === "days" ? day : undefined,
        records: [],
      };
      groups.set(id, group);
    }
    group.records.push(record);
  }
  return [...groups.values()]
    .sort((a, b) =>
      grouping === "subjects"
        ? a.label.localeCompare(b.label, moduleI18n.language, { numeric: true })
        : (b.date ?? "").localeCompare(a.date ?? ""),
    )
    .map((group) => ({
      ...group,
      summary: summarizeAttendance(group.records),
    }));
}
