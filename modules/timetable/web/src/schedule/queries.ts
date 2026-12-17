import { addDays, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

import { getSchedule, getScheduleBellSchedule } from "./api";
export const scheduleQueries = {
  bells: (start: string, end = addDays(start, 7)) =>
    queryOptions({
      queryKey: [...workspaceKey, "schedule-bell-schedule", start, end],
      queryFn: ({ signal }) => getScheduleBellSchedule(start, end, signal),
      staleTime: 60000,
    }),
  week: (from: string, to: string, student = "", includeCancelled = false) =>
    queryOptions({
      queryKey: [...workspaceKey, "schedule", from, to, student, includeCancelled],
      queryFn: ({ signal }) =>
        getSchedule(from, to, student || undefined, signal, includeCancelled),
    }),
};
