import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

import {
  dateLabel,
  ErrorState,
  LoadingState,
  LoadMore,
  PanelHeader,
  RecordRow,
  useTranslation,
} from "@bod/core";

import { LessonTime } from "../../lessons/components/LessonTime";
import { substitutionLessonKey } from "../../lessons/model";
import { useAffectedLessons } from "../hooks/useAffectedLessons";

export function AffectedLessons({
  absence,
  onOpenLesson,
}: {
  absence: Row;
  onOpenLesson: (lesson: ScheduleLesson) => void;
}) {
  const { t } = useTranslation("timetable");
  const { schedule, lessons, firstDay, through, partial } = useAffectedLessons(absence);
  return (
    <section className="ui-stack">
      <PanelHeader
        level="h3"
        title={
          lessons.length && !partial
            ? t("absence.count", { count: lessons.length })
            : t("absence.lessons")
        }
        description={
          schedule.isSuccess
            ? partial
              ? t("absence.checked", {
                  from: dateLabel(firstDay),
                  to: dateLabel(through),
                  count: lessons.length,
                })
              : lessons.length
                ? t("absence.openLesson")
                : undefined
            : undefined
        }
      />
      {schedule.isPending ? (
        <LoadingState>{t("review.loading")}</LoadingState>
      ) : schedule.isError ? (
        <ErrorState error={schedule.error} onRetry={schedule.refetch} />
      ) : lessons.length ? (
        <ul className="ui-plain-list">
          {lessons.map((lesson) => (
            <RecordRow
              key={substitutionLessonKey(lesson)}
              title={lesson.subject_name}
              open={{
                onClick: () => onOpenLesson(lesson),
                label: t("absence.cover", {
                  group: lesson.group_name,
                  date: dateLabel(lesson.starts_at, true),
                }),
              }}
            >
              <LessonTime lesson={lesson} showDate />
            </RecordRow>
          ))}
        </ul>
      ) : (
        !partial && <p>{t("absence.noLessons")}</p>
      )}
      <LoadMore {...schedule.continuation} />
    </section>
  );
}
