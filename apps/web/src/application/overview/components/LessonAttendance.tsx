import type { LessonSummary } from "@bod/api-client/types.gen";

import {
  dateLabel,
  ErrorState,
  SectionLink,
  Select,
  Skeleton,
  schoolDay,
  timeLabel,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useOverviewApis } from "../api";
import { AttendanceSummary } from "./AttendanceSummary";

// detail nacti az pri vyberu konkretni podepsane hodiny
export function LessonAttendance({ lessons }: { lessons: LessonSummary[] }) {
  const { classbook } = useOverviewApis();
  const { t } = useTranslation("overview");
  const [date, setDate] = useState("");
  const [selected, select] = useState("");
  const dates = [...new Set(lessons.map((row) => schoolDay(row.starts_at)))].sort().reverse();
  const day = dates.includes(date) ? date : dates[0];
  const entries = lessons
    .filter((row) => schoolDay(row.starts_at) === day)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const entry = entries.find((row) => row.id === selected);
  const query = useQuery(
    classbook?.classbookQueries.lessonAttendance(entry?.id ?? "") ?? {
      queryKey: ["overview", "no-lesson"],
      enabled: false,
    },
  );
  if (!classbook || !day) return null;
  return (
    <div className="ui-stack" data-compact>
      <div className="overview-attendance-filters">
        <Select
          label={t("attendance.day")}
          value={day}
          onValueChange={(value) => {
            setDate(value);
            select("");
          }}
        >
          {dates.map((value) => (
            <option key={value} value={value}>
              {dateLabel(value)}
            </option>
          ))}
        </Select>
        <Select
          label={t("attendance.lesson")}
          searchable
          value={entry?.id ?? ""}
          onValueChange={select}
        >
          <option value="">{t("attendance.pick")}</option>
          {entries.map((row) => (
            <option key={row.id} value={row.id}>
              {[timeLabel(row.starts_at), row.group_name, row.subject_name].join(" ")}
            </option>
          ))}
        </Select>
      </div>
      {entry && (
        <>
          {query.isError ? (
            <ErrorState error={query.error} onRetry={query.refetch} />
          ) : query.isPending ? (
            <Skeleton count={3} />
          ) : query.data.length ? (
            <AttendanceSummary records={query.data} staff />
          ) : (
            <p className="overview-note">{t("attendance.noStudents")}</p>
          )}
          <SectionLink
            href={classbook.journalHref({ key: entry.id, starts: entry.starts_at, entry }, day)}
          >
            {t("tasks.openLesson")}
          </SectionLink>
        </>
      )}
    </div>
  );
}
