import { workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

import { getSchedule } from "./api";
export const scheduleQueries = {
  week: (from: string, to: string, student = "", includeCancelled = false) =>
    queryOptions({
      queryKey: [...workspaceKey, "schedule", from, to, student, includeCancelled],
      queryFn: ({ signal }) =>
        getSchedule(from, to, student || undefined, signal, includeCancelled),
    }),
};
