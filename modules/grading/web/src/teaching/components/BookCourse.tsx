import type { useTeachingBook } from "../hooks/useTeachingBook";

import { Select, useTranslation } from "@bod/core";

import { CoursePicker } from "./CoursePicker";

// pro predmet v klasifikaci, pro jeho vyber pouzij CoursePicker.
export function BookCourse({
  model,
  busy = false,
}: {
  model: ReturnType<typeof useTeachingBook>;
  busy?: boolean;
}) {
  const { t } = useTranslation("grading");
  const { teacher, selectedGroup: group, selectedSubject: subject } = model;
  return teacher ? (
    <CoursePicker
      group={group}
      subject={subject}
      disabled={busy || model.loading}
      courses={model.courses}
      onChange={(course) => model.changeCourse(course.group_id, course.subject_id)}
    />
  ) : (
    <>
      <Select
        disabled={busy}
        label={t("group")}
        searchable
        value={group}
        onValueChange={(id) => model.changeCourse(id)}
      >
        {model.groupIds.map((id) => (
          <option key={id} value={id}>
            {model.groupName(id)}
          </option>
        ))}
      </Select>
      <Select
        disabled={busy}
        label={t("subject")}
        searchable
        value={subject}
        onValueChange={(id) => model.changeCourse(group, id)}
      >
        {model.subjectIds.map((id) => (
          <option key={id} value={id}>
            {model.subjectName(id)}
          </option>
        ))}
      </Select>
    </>
  );
}
