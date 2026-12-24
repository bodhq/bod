import type { LessonChoiceProps } from "@bod/school";

import {
  addDays,
  DatePicker,
  DateText,
  EmptyState,
  ErrorState,
  isSchoolDate,
  LoadingState,
  personIdFor,
  Select,
  timeLabel,
  today,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { scheduleQueries } from "../queries";

// pro volbu hodiny ve vybranem dni, vyluc zrusene hodiny a zachovej omezeni skupiny.
export function LessonChoice({ groupIds, subjectId, value, onChange }: LessonChoiceProps) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const user = useAuthUser();
  const [day, setDay] = useState(value?.scheduled_date ?? today());
  const validDay = isSchoolDate(day);
  const query = useQuery({
    ...scheduleQueries.week(day, validDay ? addDays(day, 1) : day),
    enabled: can("timetable.read") && validDay,
  });
  const rows = (query.data ?? []).filter(
    (row) =>
      row.scheduled_date === day &&
      row.change_type !== "cancelled" &&
      (!groupIds || groupIds.includes(row.group_id)) &&
      (!subjectId || row.subject_id === subjectId) &&
      (can("timetable.substitute") || row.teacher_id === personIdFor(user)),
  );
  const available =
    !value ||
    rows.some(
      (row) =>
        row.timetable_entry_id === value.timetable_entry_id &&
        row.scheduled_date === value.scheduled_date,
    );
  useEffect(() => {
    if (value && query.isSuccess && !available) onChange(null);
  }, [value, query.isSuccess, available, onChange]);
  if (!can("timetable.read")) return <p>{t("lessonChoice.permission")}</p>;
  return (
    <div className="ui-stack">
      <DatePicker
        label={t("lessonChoice.day")}
        value={day}
        onChange={(next) => {
          setDay(next);
          onChange(null);
        }}
      />
      {validDay &&
        (query.isPending ? (
          <LoadingState />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : !rows.length ? (
          <EmptyState title={t("lessonChoice.empty")} />
        ) : (
          <Select
            label={t("lessonChoice.lesson")}
            value={value?.timetable_entry_id ?? ""}
            onValueChange={(id) =>
              onChange(rows.find((row) => row.timetable_entry_id === id) ?? null)
            }
          >
            <option value="">{t("lessonChoice.choose")}</option>
            {rows.map((row) => (
              <option
                key={`${row.timetable_entry_id}:${row.scheduled_date}`}
                value={row.timetable_entry_id}
              >
                {row.subject_name}
                {", "}
                {row.group_name}
                {", "}
                {timeLabel(row.starts_at)}
                {"–"}
                {timeLabel(row.ends_at)}
              </option>
            ))}
          </Select>
        ))}
      {value && (
        <p>
          <DateText value={value.starts_at} includeTime />
          {" – "}
          <DateText value={value.ends_at} includeTime />
        </p>
      )}
    </div>
  );
}
