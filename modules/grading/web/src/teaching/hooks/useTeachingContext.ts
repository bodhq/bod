import type { GradeRead } from "@bod/api-client";

import { useAuthUser, useReferenceNames } from "@bod/core";
import { schoolRole, useTeachingChoices } from "@bod/school";

export function useTeachingContext(onDate: string, grades: GradeRead[] = []) {
  const user = useAuthUser();
  const teacher = schoolRole(user) === "teacher";
  const choices = useTeachingChoices(onDate, teacher);
  const reference = useReferenceNames(["teaching_groups", "subjects"]);
  return {
    teacher,
    choices,
    groups: {
      ...Object.fromEntries(
        grades.flatMap((g) => (g.group_name ? [[g.group_id, g.group_name]] : [])),
      ),
      ...Object.fromEntries((choices.data ?? []).map((row) => [row.group_id, row.group_name])),
      ...reference.teaching_groups,
    },
    subjects: {
      ...Object.fromEntries(
        grades.flatMap((g) => (g.subject_name ? [[g.subject_id, g.subject_name]] : [])),
      ),
      ...Object.fromEntries((choices.data ?? []).map((row) => [row.subject_id, row.subject_name])),
      ...reference.subjects,
    },
  };
}
