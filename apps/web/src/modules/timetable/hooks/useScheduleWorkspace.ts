"use client";
import type { ScheduleLesson } from "@bod/api-client/types.gen";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useAuthUser } from "@/core/auth/store";
import { useQueryValue } from "@/core/hooks/useQueryValue";
import { workspaceKey } from "@/core/records/api";
import { usePermissions, useWorkspaceRefresh } from "@/core/records/hooks";
import { addDays, isSchoolDate, monday, today } from "@/core/time/school";
import { useChildren } from "@/modules/classbook/hooks/useChildren";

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
    enabled: can("timetable.read"),
  });
  const bellSchedule = useQuery({
    queryKey: [...workspaceKey, "schedule-bell-schedule", start, end],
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
