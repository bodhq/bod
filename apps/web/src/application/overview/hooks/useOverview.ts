import { useAuthUser, usePermissions } from "@bod/core";

import { useModules } from "../../catalog";

export function useOverview() {
  const modules = useModules();
  const user = useAuthUser();
  const can = usePermissions();
  const role = modules.map((module) => module.audience?.(user)).find(Boolean);
  const personal = role === "student" || role === "parent";
  const teacher =
    !personal && (role === "teacher" || (can("classbook.write") && !can("classbook.manage")));
  const has = (id: string) => modules.some((module) => module.id === id);
  const schedule = has("timetable") && can("timetable.read");
  const schoolWeek =
    !personal && !teacher && schedule && (can("timetable.edit") || can("timetable.substitute"));
  const journal = has("classbook") && can("classbook.read");
  const excuses = has("classbook") && can("attendance.excuse");
  const deadlines =
    can("profile.self.read") &&
    ((has("forms") && can("forms.respond")) || (has("assignments") && can("assignments.submit")));
  return {
    personal,
    teacher,
    parent: role === "parent",
    schedule,
    schoolWeek,
    journal,
    deadlines,
    canDecide: !personal && excuses,
    hasSchoolRecords:
      !personal && !teacher && has("school") && (can("school.manage") || can("roles.manage")),
    hasSchoolTasks:
      !personal &&
      !teacher &&
      ((journal && can("classbook.manage")) || (has("timetable") && can("timetable.edit"))),
  };
}
