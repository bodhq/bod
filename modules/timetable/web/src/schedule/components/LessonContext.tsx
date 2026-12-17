import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ScopeModel } from "../entities";

import {
  Button,
  RecordAttachments,
  schoolDay,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { belongs } from "../entities";
import { ScheduleLessonDetail } from "./ScheduleLessonDetail";

export function LessonContext({
  lesson,
  student,
  schedule,
  model,
}: {
  lesson: ScheduleLesson;
  student: string;
  schedule: ScheduleLesson[];
  model: ScopeModel;
}) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const [, navigate] = useQueryValue("view");
  return (
    <>
      <ScheduleLessonDetail
        lesson={lesson}
        student={student}
        schedule={schedule}
        targets={model.options
          .filter((item) => item.id !== model.scope && belongs(lesson, item.id))
          .map((item) => ({ ...item, open: () => model.choose(item) }))}
      />
      {can("timetable.substitute") && (
        <Button
          variant="secondary"
          onClick={() => {
            const date = schoolDay(lesson.starts_at);
            navigate("changes", {
              changesTab: "lessons",
              changesFrom: date,
              changesTo: date,
              focusLesson: `${lesson.timetable_entry_id}:${lesson.scheduled_date}`,
              step: "",
              evidence: "",
            });
          }}
        >
          {t("navigation.changes")}
        </Button>
      )}
      {lesson.lesson_occurrence_id && (can("timetable.read") || can("timetable.substitute")) && (
        <RecordAttachments
          sourceType="lesson_occurrences"
          sourceId={lesson.lesson_occurrence_id}
          sourceLabel={lesson.subject_name}
        />
      )}
    </>
  );
}
