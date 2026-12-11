import type { SubstitutionWorkSummary } from "@bod/api-client";

import { addDays, request, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
export function useSubstitutionWork(from: string, to: string, offset: number) {
  return useQuery({
    queryKey: [...workspaceKey, "substitution-work", from, to, offset],
    queryFn: ({ signal }) =>
      request<SubstitutionWorkSummary>("GET", "/api/v1/timetable/substitution-work", {
        signal,
        query: { date_from: from, date_to: addDays(to, 1), offset, limit: 10 },
      }),
  });
}
