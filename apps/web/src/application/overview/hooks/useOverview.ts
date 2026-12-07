import { useAuthUser, usePermissions, useTranslation } from "@bod/core";

import { useModules } from "../../catalog";
import "../messages";

export function useOverview() {
  const { t } = useTranslation("overview");
  const modules = useModules();
  const user = useAuthUser();
  const can = usePermissions();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  const personal = role === "student" || role === "parent";
  const teacher =
    !personal && (role === "teacher" || (can("classbook.write") && !can("classbook.manage")));
  return {
    personal,
    teacher,
    title: personal
      ? role === "parent"
        ? t("title.child")
        : t("title.day")
      : teacher
        ? t("title.day")
        : t("title.school"),
    canDecide: !personal && can("attendance.excuse"),
    hasSchoolRecords:
      !personal &&
      !teacher &&
      ["school.manage", "rooms.manage", "timetable.edit", "roles.manage"].some(can),
    hasSchoolTasks:
      !personal &&
      !teacher &&
      ((can("classbook.manage") && can("classbook.read")) || can("timetable.edit")),
  };
}
