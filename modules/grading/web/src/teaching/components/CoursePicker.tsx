import type { TeachingChoice } from "@bod/api-client";

import { Select, useTranslation } from "@bod/core";

export type Course = Pick<
  TeachingChoice,
  "group_id" | "group_name" | "subject_id" | "subject_name"
> & { school_year_name?: string };

export const courseKey = (course: Course) => [course.group_id, course.subject_id].join(":");

// pro volbu predmetu v aktualnim rozsahu, pro popis pouzij BookCourse.
export function CoursePicker({
  courses,
  group,
  subject,
  disabled,
  onChange,
}: {
  courses: Course[];
  group: string;
  subject: string;
  disabled?: boolean;
  onChange: (course: Course) => void;
}) {
  const { t } = useTranslation("grading");
  const current = courses.find((c) => c.group_id === group && c.subject_id === subject);
  return (
    <Select
      searchable
      label={t("teachingContext")}
      disabled={disabled || !courses.length}
      value={current ? courseKey(current) : ""}
      onValueChange={(value) => {
        const choice = courses.find((c) => courseKey(c) === value);
        if (choice) onChange(choice);
      }}
    >
      {!current && <option value="">{t("chooseGroup")}</option>}
      {courses.map((choice) => (
        <option
          data-short-label={[choice.group_name, choice.school_year_name].filter(Boolean).join(", ")}
          data-category={choice.subject_name}
          key={courseKey(choice)}
          value={courseKey(choice)}
        >
          {[choice.group_name, choice.subject_name, choice.school_year_name]
            .filter(Boolean)
            .join(", ")}
        </option>
      ))}
    </Select>
  );
}
