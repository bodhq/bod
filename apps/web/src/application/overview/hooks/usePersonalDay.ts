import {
  addDays,
  schoolDay,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useSchoolDay,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useOverviewApis } from "../api";
import { chronologicalSchedule, teachingDay, teachingDayTitle } from "../day";

export function usePersonalDay() {
  const {
    classbook: { classbookQueries, getAttendanceView },
    school: { useChildren },
    timetable: { timetableQueries },
  } = useOverviewApis();
  const user = useAuthUser();
  const can = usePermissions();
  const { parent, children } = useChildren();
  const [selected, setSelected] = useQueryValue("student");
  const student = parent
    ? (children.data?.find((child) => child.student_id === selected)?.student_id ??
      children.data?.[0]?.student_id ??
      "")
    : (user?.id ?? "");
  const { day, now } = useSchoolDay();
  const from = `${day.slice(0, 7)}-01`;
  const schedule = useQuery({
    ...timetableQueries.week(day, addDays(day, 8), student),
    enabled: !!student && can("timetable.read"),
  });
  const attendance = useQuery({
    queryKey: [...workspaceKey, "dashboard-attendance", student, from, day],
    queryFn: ({ signal }) =>
      getAttendanceView(
        student,
        { from, to: addDays(day, 1) },
        { schedule: false, requests: can("attendance.request") },
        signal,
      ),
    enabled: !!student && can("classbook.read") && can("attendance.request"),
  });
  const requests = useQuery({
    ...classbookQueries.myExcuses(),
    enabled: !!student && can("attendance.request"),
  });
  const planned = chronologicalSchedule(schedule.data ?? []);
  const next = planned.find((lesson) => now == null || Date.parse(lesson.ends_at) > now);
  const scheduleDay = teachingDay(planned, day, now);
  const dayLessons = planned.filter((lesson) => schoolDay(lesson.starts_at) === scheduleDay);
  const current = dayLessons.find(
    (lesson) =>
      now != null && Date.parse(lesson.starts_at) <= now && Date.parse(lesson.ends_at) > now,
  );
  const visibleLessons = current
    ? [
        current,
        ...dayLessons.filter(
          (lesson) =>
            lesson.timetable_entry_id !== current.timetable_entry_id ||
            lesson.starts_at !== current.starts_at,
        ),
      ]
    : next
      ? dayLessons
      : [];
  const scheduleTitle = teachingDayTitle(scheduleDay, day);
  const ownRequests = (requests.data ?? []).filter((request) => request.student_id === student);
  return {
    parent,
    children,
    student,
    setSelected,
    day,
    now,
    can,
    schedule,
    attendance,
    requests,
    scheduleDay,
    scheduleTitle,
    visibleLessons,
    available: (attendance.data ?? []).filter((record) => record.can_request_excuse).length,
    pending: ownRequests.filter((request) => request.status === "open").length,
    studentQuery: `student=${encodeURIComponent(student)}`,
  };
}
