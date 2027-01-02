import type { TeachingChoice } from "@bod/api-client";

import { zMyTeachingChoicesApiV1SchoolMyTeachingChoicesGetQuery as myTeachingChoicesQuery } from "@bod/api-client/zod.gen";
import { collectPages, maxPageSize, request, usePermissions, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export function useTeachingChoices(onDate: string, enabled = true) {
  const can = usePermissions();
  const allowed = ["grading.write", "assignments.write", "calendar.write", "activities.write"].some(
    can,
  );
  return {
    allowed,
    ...useQuery({
      queryKey: [...workspaceKey, "my-teaching-choices", onDate],
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<TeachingChoice[]>("GET", "/api/v1/school/my-teaching-choices", {
              signal,
              query: { on_date: onDate, offset, limit },
            }),
          signal,
          { pageSize: maxPageSize(myTeachingChoicesQuery) },
        ),
      enabled: enabled && allowed,
    }),
  };
}
