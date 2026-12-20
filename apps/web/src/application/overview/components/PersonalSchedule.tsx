import type { usePersonalDay } from "../hooks/usePersonalDay";

import { SectionLink, useTranslation } from "@bod/core";

import { useOverviewApis } from "../api";
import { DaySchedule } from "./DaySchedule";

export function PersonalSchedule({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const { t } = useTranslation("overview");
  const { timetable } = useOverviewApis();
  const { now, schedule, scheduleDay, scheduleTitle, content, studentQuery } = model;
  return (
    <DaySchedule
      title={scheduleTitle}
      day={scheduleDay}
      week={model.week}
      context={model.children?.data?.length === 1 ? model.children.data[0]?.name : undefined}
      now={now}
      timetable={timetable}
      schedule={schedule}
      student={model.student}
      issue={model.issue}
      state={
        content.status !== "ready"
          ? content
          : {
              ...content,
              data: content.data.map((lesson) => ({
                ...("id" in lesson
                  ? {
                      id: `extra:${lesson.id}`,
                      extra: true,
                      room: lesson.room_name,
                    }
                  : {
                      id: `${lesson.timetable_entry_id}:${lesson.starts_at}`,
                      source: lesson,
                      room: lesson.room_code ?? lesson.room_name,
                      changed: lesson.change_type === "modified",
                    }),
                title: lesson.subject_name,
                starts: lesson.starts_at,
                ends: lesson.ends_at,
                person: timetable?.teacherSurname(lesson.teacher_name) ?? lesson.teacher_name,
              })),
            }
      }
      retry={model.retryContent}
      actions={
        <SectionLink
          prepareOnTouch={content.status === "ready" && !model.issue}
          href={`/app/timetable?den=${scheduleDay}&${studentQuery}`}
        >
          {t("day.timetable")}
        </SectionLink>
      }
    />
  );
}
