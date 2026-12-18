import type { AssignmentProgress, AssignmentVersionRead, WorkGroupRead } from "@bod/api-client";

import { collectPages, request } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

const path = "/api/v1/assignments";

export const assignmentWorkflowQueries = {
  recipients: (id: string) =>
    queryOptions({
      queryKey: ["assignments", "recipients", id],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(async (offset, limit) => {
          const page = await request<AssignmentProgress>("GET", `${path}/${id}/progress`, {
            signal,
            query: { offset, limit },
          });
          return page.students;
        }, signal),
    }),
  groups: (id: string) =>
    queryOptions({
      queryKey: ["assignments", "work-groups", id],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<WorkGroupRead[]>("GET", `${path}/${id}/work-groups`, {
              signal,
              query: { offset, limit },
            }),
          signal,
        ),
    }),
  version: (id: string, number: number) =>
    queryOptions({
      queryKey: ["assignments", "version", id, number],
      enabled: number > 0,
      queryFn: ({ signal }) =>
        request<AssignmentVersionRead>("GET", `${path}/${id}/versions/${number}`, { signal }),
    }),
};
