import { substitutionWorkApiV1TimetableSubstitutionWorkGet } from "@bod/api-client/sdk.gen";
import { zSubstitutionWorkApiV1TimetableSubstitutionWorkGetQuery } from "@bod/api-client/zod.gen";
import { addDays, apiClient, apiData, usePageSeries, workspaceKey } from "@bod/core";

const pageSize =
  zSubstitutionWorkApiV1TimetableSubstitutionWorkGetQuery.shape.limit.parse(undefined);

export function useSubstitutionWork(from: string, to: string) {
  return usePageSeries(
    (offset) => ({
      queryKey: [...workspaceKey, "substitution-work", from, to, offset],
      queryFn: async ({ signal }) =>
        apiData(
          await substitutionWorkApiV1TimetableSubstitutionWorkGet({
            client: apiClient,
            signal,
            query: { date_from: from, date_to: addDays(to, 1), offset, limit: pageSize },
          }),
        ),
    }),
    {
      size: pageSize,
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
