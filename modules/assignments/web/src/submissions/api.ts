import type { SubmissionRead } from "@bod/api-client";

import {
  assignmentAttemptGradesApiV1AssignmentsAttemptsAttemptIdGradesGet,
  submissionAttemptsApiV1AssignmentsSubmissionsSubmissionIdAttemptsGet,
  submissionHistoryApiV1AssignmentsSubmissionsSubmissionIdHistoryGet,
  submissionsApiV1AssignmentsAssignmentIdSubmissionsGet,
} from "@bod/api-client/sdk.gen";
import { zAssignmentAttemptGradesRead, zSubmissionRead } from "@bod/api-client/zod.gen";
import { apiClient, apiData, collectPages, i18n, PAGE_SIZE } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

async function submissionPage(assignment: string, offset: number, signal: AbortSignal) {
  return apiData(
    await submissionsApiV1AssignmentsAssignmentIdSubmissionsGet({
      client: apiClient,
      signal,
      path: { assignment_id: assignment },
      query: { offset, limit: PAGE_SIZE },
    }),
  );
}

export const submissionQueries = {
  list: (assignment: string, session: number, offset: number) =>
    queryOptions({
      queryKey: ["assignments", "submissions", assignment, session, offset],
      gcTime: 0,
      queryFn: ({ signal }) => submissionPage(assignment, offset, signal),
    }),
  history: (submission: string, student: string, session: number, offset: number) =>
    queryOptions({
      queryKey: ["assignments", "submission-history", submission, student, session, offset],
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const rows = apiData(
          await submissionHistoryApiV1AssignmentsSubmissionsSubmissionIdHistoryGet({
            client: apiClient,
            path: { submission_id: submission },
            signal,
            query: { offset, limit: PAGE_SIZE },
          }),
        );
        if (rows.some((row) => row.submission_id !== submission || row.student_id !== student))
          throw new Error(i18n.t("assignments:attempts.submissionUnavailable"));
        return rows;
      },
    }),
  detail: (assignment: string, submission: string, session: number) =>
    queryOptions({
      queryKey: ["assignments", "submission-route", assignment, submission, session],
      gcTime: 0,
      queryFn: async ({ signal }): Promise<SubmissionRead | null> => {
        if (!zSubmissionRead.shape.id.safeParse(submission).success) return null;
        for (let offset = 0; ; offset += PAGE_SIZE) {
          const page = await submissionPage(assignment, offset, signal);
          const found = page.find(
            (row) => row.id === submission && row.assignment_id === assignment,
          );
          if (found) return found;
          if (page.length < PAGE_SIZE) return null;
        }
      },
    }),
};

export const attemptQueries = {
  list: (submission: string, session: number) =>
    queryOptions({
      queryKey: ["assignments", "attempts", submission, session],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await submissionAttemptsApiV1AssignmentsSubmissionsSubmissionIdAttemptsGet({
                client: apiClient,
                signal,
                path: { submission_id: submission },
                query: { offset, limit },
              }),
            ),
          signal,
        ),
    }),
  grades: (attempt: string, access: "reader" | "editor" | null, session: number) =>
    queryOptions({
      queryKey: ["assignments", "attempt-grades", attempt, access, session],
      enabled: !!access && !!attempt,
      gcTime: 0,
      retry: false,
      queryFn: async ({ signal }) => {
        const result = await assignmentAttemptGradesApiV1AssignmentsAttemptsAttemptIdGradesGet({
          client: apiClient,
          signal,
          path: { attempt_id: attempt },
        });
        // starsi API dovoluje cteni vazeb jen hodnoticimu
        if (
          access === "reader" &&
          (result.response?.status === 403 || result.response?.status === 404)
        )
          return null;
        const data = zAssignmentAttemptGradesRead.parse(apiData(result));
        return data.available && data.attempt_id === attempt ? data : null;
      },
    }),
};
