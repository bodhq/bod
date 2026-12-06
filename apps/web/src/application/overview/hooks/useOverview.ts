import { useAuthUser, usePermissions } from "@bod/core";
import { schoolRole } from "@bod/school";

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
