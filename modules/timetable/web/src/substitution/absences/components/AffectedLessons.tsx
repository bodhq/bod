import type { Row } from "@bod/core";

import {
  addDays,
  dateLabel,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  schoolDay,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { scheduleQueries } from "../../../schedule/queries";
import { substitutionLessonKey } from "../../lessons/model";

export function AffectedLessons({
  absence,
  onOpenLesson,
}: {
  absence: Row;
  onOpenLesson: () => void;
}) {
  const { t } = useTranslation("timetable");
  const [, setSection] = useQueryValue("changesTab");
  const start = String(absence.starts_at);
  const end = String(absence.ends_at);
  const firstDay = schoolDay(start);
  const lastDay = schoolDay(new Date(Date.parse(end) - 1).toISOString());
  const [offset, setOffset] = useState(0);
  const from = addDays(firstDay, offset);
  const days = Math.round((Date.parse(lastDay) - Date.parse(firstDay)) / 86400000) + 1;
  const count = Math.min(days - offset, 7);
  const to = addDays(from, count);
  const schedule = useQuery({
    ...scheduleQueries.week(from, to),
    staleTime: 0,
  });
  const lessons = (schedule.data ?? []).filter(
    (lesson) =>
      lesson.teacher_id === absence.teacher_id &&
      lesson.change_type !== "cancelled" &&
      Date.parse(lesson.starts_at) < Date.parse(end) &&
      Date.parse(lesson.ends_at) > Date.parse(start),
  );
  return (
    <section className="ui-stack">
      <h3>{t("absence.lessons")}</h3>
      {days > 7 && (
        <p>
          {dateLabel(from)}
          {" – "}
          {dateLabel(addDays(to, -1))}
        </p>
      )}
      {schedule.isPending ? (
        <LoadingState>{t("review.loading")}</LoadingState>
      ) : schedule.isError ? (
        <ErrorState error={schedule.error} onRetry={() => void schedule.refetch()} />
      ) : lessons.length ? (
        <ul className="ui-plain-list">
          {lessons.map((lesson) => {
            const day = schoolDay(lesson.starts_at);
            const key = substitutionLessonKey(lesson);
            return (
              <li key={key}>
                <NavigationButton
                  size="default"
                  onClick={() => {
                    onOpenLesson();
                    setSection("lessons", {
                      changesFrom: day,
                      changesTo: day,
                      focusLesson: key,
                      evidence: "",
                    });
                  }}
                >
                  {[dateLabel(lesson.starts_at, true), lesson.subject_name, lesson.group_name].join(
                    ", ",
                  )}
                </NavigationButton>
              </li>
            );
          })}
        </ul>
      ) : (
        <p>{t("absence.noLessons")}</p>
      )}
      {days > 7 && (
        <Pagination
          offset={offset}
          pageSize={7}
          count={count}
          total={days}
          onChange={setOffset}
          pending={schedule.isFetching}
        />
      )}
    </section>
  );
}
