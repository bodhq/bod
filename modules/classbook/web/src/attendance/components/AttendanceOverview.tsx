import type { AbsenceSummary } from "@bod/api-client";
import type { AttendanceGrouping } from "../attendance-overview";
import type { useAttendanceOverview } from "../hooks/useAttendanceOverview";

import {
  DataTable,
  DateText,
  DetailList,
  EmptyState,
  NavigationLink,
  Stack,
  useTranslation,
} from "@bod/core";

export function AttendanceOverview({
  summary,
  grouping,
  requestStudent,
  dayActions,
}: {
  summary?: AbsenceSummary;
  grouping: AttendanceGrouping;
  requestStudent?: string;
  dayActions?: ReturnType<typeof useAttendanceOverview>["actions"];
}) {
  const { t, i18n } = useTranslation("classbook");
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 });
  const minutes = (count: number | undefined) =>
    count === undefined ? t("overview.incomplete") : t("summary.minutes", { count });
  return (
    <Stack>
      {summary && summary.checked_lessons > 0 && (
        <DetailList
          layout="metrics"
          items={[
            { key: "checked", label: t("summary.lessons"), value: summary.checked_lessons },
            {
              key: "recorded",
              label: t("desk.recorded"),
              value: summary.recorded_attendance_count,
            },
            { key: "missing", label: t("desk.missing"), value: summary.missing_attendance_count },
          ]}
        />
      )}
      {summary && !summary.recorded_scope_complete && (
        <p role="status">{t("summary.missing", { count: summary.missing_attendance_count })}</p>
      )}
      {summary && !summary.groups.length ? (
        <EmptyState title={t("overview.empty")} />
      ) : (
        <DataTable
          label={t("overview.title")}
          pending={!summary}
          rows={summary?.groups ?? []}
          getKey={(row) => row.day ?? row.subject_id ?? "unknown"}
          actions={
            requestStudent && grouping === "days" && dayActions?.size
              ? (row) => {
                  const action = row.day ? dayActions.get(row.day) : null;
                  if (!action || !row.day) return null;
                  const request = action.requests.size === 1 ? [...action.requests][0] : undefined;
                  if (!action.eligible && !request) return t("attendance.pending");
                  const query = new URLSearchParams({ student: requestStudent });
                  if (action.eligible) {
                    query.set("view", "attendance");
                    query.set("absenceDay", row.day);
                  } else if (request) {
                    query.set("view", "excuses");
                    query.set("request", request);
                  }
                  return (
                    <NavigationLink href={`/app/classbook?${query}`}>
                      {t(action.eligible ? "excuses.checkDay" : "attendance.pending")}
                    </NavigationLink>
                  );
                }
              : undefined
          }
          columns={[
            {
              key: "group",
              label: t(grouping === "subjects" ? "overview.bySubjects" : "overview.byDays"),
              render: (row) =>
                row.day ? (
                  <DateText value={row.day} />
                ) : (
                  <strong>{row.subject_name ?? t("copy.subjectNotSpecified")}</strong>
                ),
            },
            {
              key: "lessons",
              numeric: true,
              label: t("summary.lessons"),
              render: (row) => row.lesson_count,
            },
            {
              key: "percentage",
              numeric: true,
              label: t("overview.absence"),
              render: (row) =>
                row.missing_attendance_count || !row.scheduled_minutes
                  ? t("overview.incomplete")
                  : t("summary.percent", {
                      value: number.format(
                        ((row.absent_minutes ?? 0) / row.scheduled_minutes) * 100,
                      ),
                    }),
            },
            {
              key: "absence",
              numeric: true,
              label: t("summary.absentTime"),
              render: (row) => minutes(row.absent_minutes),
            },
            {
              key: "excused",
              numeric: true,
              label: t("overview.excused"),
              render: (row) => minutes(row.excused_minutes),
            },
            {
              key: "unexcused",
              numeric: true,
              label: t("attendance.unexcused"),
              render: (row) => minutes(row.unexcused_minutes),
            },
            {
              key: "unresolved",
              numeric: true,
              label: t("overview.unresolved"),
              render: (row) => minutes(row.unresolved_minutes),
            },
          ]}
        />
      )}
      {summary && !!summary.groups.length && (
        <p className="attendance-hint">{t("summary.scope")}</p>
      )}
    </Stack>
  );
}
