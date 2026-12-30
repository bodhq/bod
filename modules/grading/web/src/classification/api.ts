import type {
  ClassificationConfirm,
  ClassificationIntent,
  ClassificationRead,
  ClassificationScope,
  ClosureConfirm,
  ClosureRead,
} from "@bod/api-client";

import {
  extractApiV1GradingClassificationClosuresClosureIdExtractGet,
  gradebookApiV1GradingGradebookGet,
  listDecisionsApiV1GradingClassificationDecisionsGet,
  previewClosureApiV1GradingClassificationClosurePreviewPost,
  previewDecisionApiV1GradingClassificationDecisionPreviewPost,
  readClosureApiV1GradingClassificationClosuresClosureIdGet,
  readDecisionApiV1GradingClassificationDecisionsDecisionIdGet,
} from "@bod/api-client/sdk.gen";
import { addDays, apiClient, apiData, collectPages, useDomainCommand } from "@bod/core";
import { queryOptions, useMutation } from "@tanstack/react-query";

export const classificationQueries = {
  extract: (id: string, variant: "original" | "corrected") =>
    queryOptions({
      queryKey: ["grading", "closure-extract", id, variant],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await extractApiV1GradingClassificationClosuresClosureIdExtractGet({
            client: apiClient,
            signal,
            path: { closure_id: id },
            query: { variant },
          }),
        ),
    }),
  roster: (scope: ClassificationScope, enabled: boolean) =>
    queryOptions({
      queryKey: ["grading", "classification-roster", scope],
      gcTime: 0,
      enabled,
      queryFn: ({ signal }) =>
        collectPages(async (offset, limit) => {
          const page = apiData(
            await gradebookApiV1GradingGradebookGet({
              client: apiClient,
              signal,
              query: {
                ...scope,
                roster_on: addDays(scope.period_to, -1),
                roster_scope: "on_date",
                student_offset: offset,
                student_limit: limit,
                include_classification: true,
                grade_limit: 1,
                assessment_limit: 1,
              },
            }),
          );
          return page.students.map(({ student_id, name, classification_summary }) => ({
            student_id,
            name,
            classification_summary,
          }));
        }, signal),
    }),
  decisions: (scope: ClassificationScope, student?: string) =>
    queryOptions({
      queryKey: ["grading", "decisions", scope, student],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await listDecisionsApiV1GradingClassificationDecisionsGet({
                client: apiClient,
                signal,
                query: { ...scope, student_id: student, latest_only: !student, offset, limit },
              }),
            ),
          signal,
        ),
    }),
  decision: (id: string) =>
    queryOptions({
      queryKey: ["grading", "decision", id],
      gcTime: 0,
      enabled: !!id,
      queryFn: async ({ signal }) =>
        apiData(
          await readDecisionApiV1GradingClassificationDecisionsDecisionIdGet({
            client: apiClient,
            signal,
            path: { decision_id: id },
          }),
        ),
    }),
  closurePreview: (scope: ClassificationScope) =>
    queryOptions({
      queryKey: ["grading", "closure-preview", scope],
      gcTime: 0,
      refetchOnWindowFocus: false,
      retry: false,
      queryFn: async ({ signal }) =>
        apiData(
          await previewClosureApiV1GradingClassificationClosurePreviewPost({
            client: apiClient,
            signal,
            body: scope,
          }),
        ),
    }),
  closure: (id: string) =>
    queryOptions({
      queryKey: ["grading", "closure", id],
      gcTime: 0,
      enabled: !!id,
      queryFn: async ({ signal }) =>
        apiData(
          await readClosureApiV1GradingClassificationClosuresClosureIdGet({
            client: apiClient,
            signal,
            path: { closure_id: id },
          }),
        ),
    }),
};

export function useDecisionPreview() {
  return useMutation({
    retry: false,
    mutationFn: async (body: ClassificationIntent) =>
      apiData(
        await previewDecisionApiV1GradingClassificationDecisionPreviewPost({
          client: apiClient,
          body,
        }),
      ),
  });
}

export function useClassificationActions() {
  const command = useDomainCommand("grading");
  return {
    decide: (body: Omit<ClassificationConfirm, "command_id">) =>
      command.mutateAsync({
        path: "/api/v1/grading/classification/decisions",
        body,
      }) as Promise<ClassificationRead>,
    close: (body: Omit<ClosureConfirm, "command_id">) =>
      command.mutateAsync({
        path: "/api/v1/grading/classification/closures",
        body,
      }) as Promise<ClosureRead>,
  };
}
