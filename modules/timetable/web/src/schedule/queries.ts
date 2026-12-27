import { addDays, workspaceKey } from "@bod/core";
import { type QueryClient, queryOptions } from "@tanstack/react-query";

import { extraApi } from "../substitution/extra/api";
import { getLunchIntervals, getSchedule, getScheduleBellSchedule } from "./api";
import { bellKey } from "./bell-key";

export const scheduleQueries = {
  extras: (from: string, to: string, student = "") =>
    queryOptions({
      queryKey: [...workspaceKey, "extra-lessons", from, to, student],
      queryFn: async ({ signal }) => {
        const rows = await extraApi.published(from, to, student, signal);
        return [...new Map(rows.map((row) => [row.id, row])).values()];
      },
      staleTime: 30000,
    }),
  lunch: (start: string, student: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "schedule-lunch", start, student],
      queryFn: ({ signal }) => getLunchIntervals(start, addDays(start, 7), student, signal),
      staleTime: 30000,
    }),
  bells: (start: string, end = addDays(start, 7)) =>
    queryOptions({
      queryKey: bellKey(start, end),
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

export function prepareWeek(cache: QueryClient, start: string, student: string) {
  void cache.prefetchQuery({
    ...scheduleQueries.week(start, addDays(start, 7), student, true),
    staleTime: 30000,
  });
  void cache.prefetchQuery(scheduleQueries.bells(start));
}
