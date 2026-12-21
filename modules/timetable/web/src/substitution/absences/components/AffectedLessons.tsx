import type { Row } from "@bod/core";

import {
  addDays,
  dateLabel,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  schoolDay,
  usePageSeries,
  useQueryValue,
  useTranslation,
} from "@bod/core";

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

  const days = Math.round((Date.parse(lastDay) - Date.parse(firstDay)) / 86400000) + 1;
  const schedule = usePageSeries(
    (offset) => ({
      ...scheduleQueries.week(
        addDays(firstDay, offset),
        addDays(firstDay, Math.min(days, offset + 7)),
      ),
      staleTime: 0,
    }),
    { size: 7, count: () => 7, total: () => days, merge: (pages) => pages.flat() },
  );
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
          {dateLabel(firstDay)}
          {" – "}
          {dateLabel(addDays(firstDay, Math.min(days, schedule.continuation.loaded || 7) - 1))}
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
      {days > 7 && <LoadMore {...schedule.continuation} />}
    </section>
  );
}
