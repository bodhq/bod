import type { usePersonalDay } from "../hooks/usePersonalDay";

import { queryContent, SectionLink, useTranslation } from "@bod/core";

import { useOverviewApis } from "../api";
import { DaySchedule } from "./DaySchedule";

export function PersonalSchedule({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const { t } = useTranslation("overview");
  const { timetable } = useOverviewApis();
  const { now, schedule, scheduleDay, scheduleTitle, visibleLessons, studentQuery } = model;
  return (
    <DaySchedule
      title={scheduleTitle}
      day={scheduleDay}
      context={model.children?.data?.length === 1 ? model.children.data[0]?.name : undefined}
      now={now}
      state={queryContent(schedule, () =>
        visibleLessons.map((lesson) => ({
          id: `${lesson.timetable_entry_id}:${lesson.starts_at}`,
          title: lesson.subject_name,
          starts: lesson.starts_at,
          ends: lesson.ends_at,
          room: lesson.room_code ?? lesson.room_name,
          person: timetable?.teacherSurname(lesson.teacher_name) ?? lesson.teacher_name,
          changed: lesson.change_type === "modified",
        })),
      )}
      retry={schedule.refetch}
      actions={
        <SectionLink href={`/app/timetable?den=${scheduleDay}&${studentQuery}`}>
          {t("day.timetable")}
        </SectionLink>
      }
    />
  );
}
