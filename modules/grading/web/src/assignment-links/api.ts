import type { GradeAssignmentLinkRead, GradeRead } from "@bod/api-client";
import type { AttemptGradingProps } from "@bod/assignments";

import { getAssignmentAttemptLinkApiV1GradingGradesGradeIdAssignmentAttemptGet } from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiNullableData,
  collectPages,
  request,
  useAuthStore,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

const path = "/api/v1/grading/grades";
export const attemptGradeQueries = {
  grades: (context: AttemptGradingProps) =>
    queryOptions({
      queryKey: [
        "grading",
        "attempt-course-grades",
        context.studentId,
        context.groupId,
        context.subjectId,
      ],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<GradeRead[]>("GET", path, {
              signal,
              query: {
                student_id: context.studentId,
                group_id: context.groupId,
                subject_id: context.subjectId,
                offset,
                limit,
              },
            }),
          signal,
        ),
    }),
  link: (id: string) =>
    queryOptions({
      queryKey: ["grading", "assignment-link", id],
      enabled: !!id,
      gcTime: 0,
      queryFn: async ({ signal }): Promise<GradeAssignmentLinkRead | null> => {
        const result = await getAssignmentAttemptLinkApiV1GradingGradesGradeIdAssignmentAttemptGet({
          client: apiClient,
          path: { grade_id: id },
          signal,
        });
        return apiNullableData(result);
      },
    }),
};
export function useAttemptLinkActions() {
  const command = useDomainCommand("grading"),
    client = useQueryClient();
  const version = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation();
  return async (grade: GradeRead, attempt: string, reason?: string) => {
    const check = () => {
      if (version !== useAuthStore.getState().sessionVersion)
        throw Object.assign(new Error(t("command.sessionChanged")), { status: 409 });
    };
    check();
    let result: unknown;
    try {
      result = await command.mutateAsync({
        path: `${path}/${grade.id}/assignment-attempt${reason === undefined ? "" : "/remove"}`,
        body: {
          attempt_id: attempt,
          expected_revision: grade.revision,
          ...(reason === undefined ? {} : { reason }),
        },
      });
    } catch (error) {
      if ((error as { status?: number }).status === 409)
        void client.invalidateQueries({ queryKey: ["grading"] });
      throw error;
    }
    check();
    void client.invalidateQueries({ queryKey: ["assignments", "attempt-grades", attempt] });
    return result;
  };
}
