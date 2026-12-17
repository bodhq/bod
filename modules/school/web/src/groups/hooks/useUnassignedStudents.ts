import type { UnassignedStudentRead } from "@bod/api-client";

import { collectPages, request, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export const useUnassignedStudents = (year: string, onDate: string, enabled = true) =>
  useQuery({
    queryKey: [...workspaceKey, "unassigned-students", year, onDate],
    enabled: enabled && !!year && !!onDate,
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<UnassignedStudentRead[]>("GET", "/api/v1/school/unassigned-students", {
            signal,
            query: { school_year_id: year, on_date: onDate, offset, limit },
          }),
        signal,
      ),
  });
