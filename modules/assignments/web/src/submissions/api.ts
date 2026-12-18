import type {
  AssignmentAttemptGradesRead,
  AssignmentAttemptRead,
  SubmissionRead,
} from "@bod/api-client";

import { collectPages, request } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const submissionQuery = (assignment: string, submission: string) =>
  queryOptions({
    queryKey: ["assignments", "submission-route", assignment, submission],
    gcTime: 0,
    queryFn: async ({ signal }): Promise<SubmissionRead | null> => {
      const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!valid.test(submission)) return null;
      for (let offset = 0; ; offset += 100) {
        const page = await request<SubmissionRead[]>(
          "GET",
          `/api/v1/assignments/${assignment}/submissions`,
          { signal, query: { offset, limit: 100 } },
        );
        const found = page.find((row) => row.id === submission);
        if (found) return found;
        if (page.length < 100) return null;
      }
    },
  });

export const attemptQueries = {
  list: (submission: string) =>
    queryOptions({
      queryKey: ["assignments", "attempts", submission],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<AssignmentAttemptRead[]>(
              "GET",
              `/api/v1/assignments/submissions/${submission}/attempts`,
              { signal, query: { offset, limit } },
            ),
          signal,
        ),
    }),
  grades: (attempt: string, enabled: boolean) =>
    queryOptions({
      queryKey: ["assignments", "attempt-grades", attempt],
      enabled: enabled && !!attempt,
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<AssignmentAttemptGradesRead>(
          "GET",
          `/api/v1/assignments/attempts/${attempt}/grades`,
          { signal },
        ),
    }),
};
