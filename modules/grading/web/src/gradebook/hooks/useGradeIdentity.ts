import type { GradeRead } from "@bod/api-client";

import { useReferenceNames, useTranslation } from "@bod/core";

export function useGradeIdentity() {
  const { t } = useTranslation("grading");
  const names = useReferenceNames(["users", "subjects", "teaching_groups"]);
  return (current: GradeRead) => ({
    student: current.student_name ?? names.users?.[current.student_id] ?? t("unknownPerson"),
    group: current.group_name ?? names.teaching_groups?.[current.group_id] ?? t("unknownGroup"),
    subject: current.subject_name ?? names.subjects?.[current.subject_id] ?? t("unknownSubject"),
    teacher: current.teacher_name ?? names.users?.[current.created_by],
  });
}
