import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

import { zTeacherUnavailabilityRead } from "@bod/api-client/zod.gen";
import { schoolDay, useQueryValue } from "@bod/core";

import { substitutionLessonKey } from "../../lessons/model";

export function useAbsenceNavigation() {
  const [requested, setRequested] = useQueryValue("teacherAbsence");
  const [, setSection] = useQueryValue("changesTab");
  const id = zTeacherUnavailabilityRead.shape.id.safeParse(requested).data;
  return {
    selection: {
      row: id ? { id } : null,
      onChange: (row: Row | null) => setRequested(row ? String(row.id) : "", {}, { replace: true }),
    },
    openLesson: (lesson: ScheduleLesson) => {
      const day = schoolDay(lesson.starts_at);
      setSection("lessons", {
        changesFrom: day,
        changesTo: day,
        focusLesson: substitutionLessonKey(lesson),
        evidence: "",
      });
    },
    returnToAbsence: id
      ? () => setSection("absences", { focusLesson: "", evidence: "" })
      : undefined,
  };
}
