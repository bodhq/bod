"use client";

import { schoolRole } from "@/core/auth/roles";
import { useAuthUser } from "@/core/auth/store";
import { usePermissions } from "@/core/records/hooks";

export function useOverview() {
  const user = useAuthUser();
  const can = usePermissions();
  const role = schoolRole(user);
  const personal = role === "student" || role === "parent";
  const teacher =
    !personal && (role === "teacher" || (can("classbook.write") && !can("classbook.manage")));
  return {
    personal,
    teacher,
    title: personal
      ? role === "parent"
        ? "Přehled dítěte"
        : "Můj den"
      : teacher
        ? "Můj den"
        : "Přehled školy",
    canDecide: !personal && can("attendance.excuse"),
    hasSchoolRecords:
      !personal && !teacher && ["school.manage", "rooms.manage", "timetable.edit"].some(can),
    hasSchoolTasks:
      !personal &&
      !teacher &&
      ((can("classbook.manage") && can("classbook.read")) || can("timetable.edit")),
  };
}
