import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ScopeModel } from "../entities";

import {
  NavigationButton,
  personIdFor,
  RecordAttachments,
  schoolDay,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { schoolRole } from "@bod/school";

import { canProposeChange, substitutionLessonKey } from "../../substitution/lessons/model";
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
  const user = useAuthUser();
  const substitute = can("timetable.substitute");
  const propose =
    schoolRole(user) === "teacher" &&
    can("timetable.read") &&
    canProposeChange(lesson, personIdFor(user));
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
      {(substitute || propose) && (
        <NavigationButton
          size="default"
          onClick={() => {
            const date = schoolDay(lesson.starts_at);
            navigate("changes", {
              changesTab: substitute ? "lessons" : "requests",
              changesFrom: date,
              changesTo: date,
              focusLesson: substitutionLessonKey(lesson),
              step: "",
              evidence: "",
            });
          }}
        >
          {t(substitute ? "navigation.changes" : "requests.new")}
        </NavigationButton>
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
