import type { OverviewModel } from "../hooks/useOverview";

import {
  addDays,
  personIdFor,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useSchoolDay,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useOverviewApis } from "../api";
import { bySchoolDay, teachingDay, teachingDayTitle } from "../day";
import { dayContent, useDaySchedule } from "./useDaySchedule";
import { useWeek } from "./useWeek";

export function usePersonalDay(
  selection: ReturnType<typeof import("@bod/school").useChildren> | null,
  display: Pick<OverviewModel, "day" | "attendance">,
) {
  const { school, classbook, timetable } = useOverviewApis();
  const user = useAuthUser();
  const can = usePermissions();
  const parent = selection?.parent ?? false;
  const children = selection?.children;
  const [selected, setSelected] = useQueryValue("student");
  const student = selection?.parent
    ? (school?.resolveChild(selection.available, selected)?.student_id ?? "")
    : (personIdFor(user) ?? "");
  const { day, now } = useSchoolDay();
  const from = `${day.slice(0, 7)}-01`;
  const scheduleEnabled = display.day && !!student && !!timetable && can("timetable.read");
  const attendanceEnabled = display.attendance && !!student && !!classbook && can("classbook.read");
  const requestEnabled = attendanceEnabled && can("attendance.request");
  const { planned, extras, sources } = useDaySchedule(day, scheduleEnabled, { student });
  const attendance = useQuery({
    queryKey: [...workspaceKey, "dashboard-attendance", student, from, day, requestEnabled],
    queryFn: ({ signal }) =>
      classbook?.getAttendanceView(
        student,
        { from, to: addDays(day, 1) },
        { requests: requestEnabled },
        signal,
      ) ?? [],
    enabled: attendanceEnabled,
  });
  const requests = useQuery({
    ...(classbook?.classbookQueries.myExcuses() ?? { queryKey: ["overview", "no-excuses"] }),
    enabled: requestEnabled,
  });
  const timeline = [...planned, ...extras].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at),
  );
  const week = useWeek(day, teachingDay(timeline, day, now), student);
  const scheduleDay = week.selected;
  const days = bySchoolDay(timeline);
  const visibleLessons = days.get(scheduleDay) ?? [];
  const scheduleTitle = teachingDayTitle(scheduleDay, day);
  const ownRequests = (requests.data ?? []).filter((request) => request.student_id === student);
  return {
    parent,
    children,
    student,
    childValue: student || selected,
    setSelected,
    day,
    now,
    scheduleEnabled,
    attendanceEnabled,
    requestEnabled,
    schedule: planned,
    attendance,
    requests,
    scheduleDay,
    scheduleTitle,
    week: { ...week, counts: week.dates.map((date) => days.get(date)?.length ?? 0) },
    ...dayContent(visibleLessons, sources),
    available: (attendance.data ?? []).filter((record) => record.can_request_excuse).length,
    pending: ownRequests.filter((request) => request.status === "open").length,
    studentQuery: `student=${encodeURIComponent(student)}`,
  };
}
