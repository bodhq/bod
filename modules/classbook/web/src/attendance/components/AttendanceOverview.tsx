import type { AbsenceSummary } from "@bod/api-client";
import type { AttendanceGrouping } from "../attendance-overview";

import { DataTable, DateText, EmptyState, useTranslation } from "@bod/core";
export function AttendanceOverview({
  summary,
  grouping,
}: {
  summary?: AbsenceSummary;
  grouping: AttendanceGrouping;
}) {
  const { t, i18n } = useTranslation("classbook");
  const number = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 1 });
  return (
    <div className="ui-stack">
      <p>{t("summary.scope")}</p>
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
            { key: "lessons", label: t("summary.lessons"), render: (row) => row.lesson_count },
            {
              key: "percentage",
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
              label: t("summary.absentTime"),
              render: (row) => t("summary.minutes", { count: row.absent_minutes }),
            },
            {
              key: "excused",
              label: t("overview.excused"),
              render: (row) => t("summary.minutes", { count: row.excused_minutes }),
            },
            {
              key: "unexcused",
              label: t("attendance.unexcused"),
              render: (row) => t("summary.minutes", { count: row.unexcused_minutes }),
            },
            {
              key: "unresolved",
              label: t("overview.unresolved"),
              render: (row) => t("summary.minutes", { count: row.unresolved_minutes }),
            },
          ]}
        />
      )}
    </div>
  );
}
