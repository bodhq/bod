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
import { useState } from "react";

import { getScheduleBellSchedule } from "../api";
import { timetableQueries } from "../queries";

export function useScheduleWorkspace() {
  const user = useAuthUser();
  const can = usePermissions();
  const refresh = useWorkspaceRefresh();
  const [requestedDay, setDay] = useQueryValue("den");
  const day = isSchoolDate(requestedDay) ? requestedDay : today();
  const start = monday(day);
  const setStart = (value: string) => setDay(monday(value));
  const [student, setStudent] = useQueryValue("student");
  const { parent, children } = useChildren();
  const [recording, setRecording] = useState<ScheduleLesson | null>(null);
  const end = addDays(start, 7);
  const query = useQuery({
    ...timetableQueries.week(start, end, student),
    placeholderData: keepPreviousData,
    enabled: can("timetable.read"),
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
