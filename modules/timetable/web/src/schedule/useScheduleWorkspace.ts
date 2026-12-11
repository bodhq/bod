import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  addDays,
  isSchoolDate,
  monday,
  today,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useChildren } from "@bod/school";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { getScheduleBellSchedule } from "./api";
import { scheduleQueries } from "./queries";

export function useScheduleWorkspace() {
  const user = useAuthUser();
  const can = usePermissions();
  const refresh = useWorkspaceRefresh();
  const [requestedDay, setDay] = useQueryValue("den");
  const day = isSchoolDate(requestedDay) ? requestedDay : today();
  const start = monday(day);
  const setStart = (value: string) => setDay(monday(value));
  const [requestedStudent, setStudent] = useQueryValue("student");
  const { parent, children } = useChildren();
  const childKey = `bod:timetable:child:${user?.id ?? ""}`;
  const rememberedChild = useMemo(() => {
    try {
      return localStorage.getItem(childKey) ?? "";
    } catch {
      return "";
    }
  }, [childKey]);
  const childIds = children.data?.map((child) => child.student_id) ?? [];
  const student = parent
    ? (childIds.find((id) => id === requestedStudent) ??
      childIds.find((id) => id === rememberedChild) ??
      childIds[0] ??
      "")
    : requestedStudent;
  useEffect(() => {
    if (!parent || !student) return;
    if (student !== requestedStudent) setStudent(student, {}, { replace: true });
    try {
      localStorage.setItem(childKey, student);
    } catch {
      /* ulozeni preference nesmi blokovat rozvrh */
    }
  }, [parent, student, requestedStudent, setStudent, childKey]);
  const [recording, setRecording] = useState<ScheduleLesson | null>(null);
  const end = addDays(start, 7);
  const query = useQuery({
    ...scheduleQueries.week(start, end, student, true),
    placeholderData: parent ? undefined : keepPreviousData,
    enabled: can("timetable.read") && (!parent || !!student),
  });
  const bellSchedule = useQuery({
    queryKey: [...workspaceKey, "schedule-bell-schedule", start, end],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getScheduleBellSchedule(start, end, signal),
    enabled: can("timetable.read"),
  });
  return {
    user,
    can,
    refresh,
    start,
    day,
    setDay,
    setStart,
    setStudent,
    student,
    parent,
    children,
    recording,
    setRecording,
    end,
    query,
    bellSchedule,
  };
}
