import type { SubstitutionWorkSummary } from "@bod/api-client";

import { addDays, request, usePageSeries, workspaceKey } from "@bod/core";
export function useSubstitutionWork(from: string, to: string) {
  return usePageSeries(
    (offset) => ({
      queryKey: [...workspaceKey, "substitution-work", from, to, offset],
      queryFn: ({ signal }) =>
        request<SubstitutionWorkSummary>("GET", "/api/v1/timetable/substitution-work", {
          signal,
          query: { date_from: from, date_to: addDays(to, 1), offset, limit: 10 },
        }),
    }),
    {
      size: 10,
      count: (p) => Math.max(p.extra_lessons.length, p.unavailability.length),
      total: (p) => Math.max(p.total_extra_lessons, p.total_unavailability),
      merge: (pages) => ({
        ...pages[0],
        extra_lessons: pages.flatMap((p) => p.extra_lessons),
        unavailability: pages.flatMap((p) => p.unavailability),
      }),
    },
  );
}
