import type {
  ApprovedPolicyRead,
  ApproveException,
  ApprovePolicy,
  PolicyExceptionRead,
  RevisionCommand,
} from "@bod/api-client";

import {
  listExceptionsApiV1GradingPoliciesExceptionsGet,
  listPoliciesApiV1GradingPoliciesGet,
  previewApprovalApiV1GradingPoliciesDraftsDraftIdApprovalPreviewGet,
  readExceptionApiV1GradingPoliciesExceptionsExceptionIdGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages, useDomainCommand } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const policyQueries = {
  exceptions: (policy: string, student: string, offset: number, limit: number) =>
    queryOptions({
      queryKey: ["grading", "policy-exceptions", policy, student, offset, limit],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await listExceptionsApiV1GradingPoliciesExceptionsGet({
            client: apiClient,
            signal,
            query: { policy_id: policy, student_id: student, offset, limit },
          }),
        ),
    }),
  approved: (year: string, subject?: string) =>
    queryOptions({
      queryKey: ["grading", "approved-policies", year, subject],
      enabled: !!year,
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await listPoliciesApiV1GradingPoliciesGet({
                client: apiClient,
                signal,
                query: {
                  school_year_id: year,
                  subject_id: subject,
                  offset,
                  limit,
                },
              }),
            ),
          signal,
        ),
    }),
  preview: (id: string) =>
    queryOptions({
      queryKey: ["grading", "policy-approval", id],
      gcTime: 0,
      refetchOnWindowFocus: false,
      enabled: !!id,
      queryFn: async ({ signal }) =>
        apiData(
          await previewApprovalApiV1GradingPoliciesDraftsDraftIdApprovalPreviewGet({
            client: apiClient,
            signal,
            path: { draft_id: id },
          }),
        ),
    }),
  exception: (id: string) =>
    queryOptions({
      queryKey: ["grading", "policy-exception", id],
      gcTime: 0,
      enabled: !!id,
      queryFn: async ({ signal }) =>
        apiData(
          await readExceptionApiV1GradingPoliciesExceptionsExceptionIdGet({
            client: apiClient,
            signal,
            path: { exception_id: id },
          }),
        ),
    }),
};

export function usePolicyActions() {
  const command = useDomainCommand("grading");
  return {
    ...command,
    approve: (id: string, body: Omit<ApprovePolicy, "command_id">) =>
      command.mutateAsync({
        path: `/api/v1/grading/policies/drafts/${id}/approve`,
        body,
      }) as Promise<ApprovedPolicyRead>,
    grant: (id: string, body: Omit<ApproveException, "command_id">) =>
      command.mutateAsync({
        path: `/api/v1/grading/policies/${id}/exceptions`,
        body,
      }) as Promise<PolicyExceptionRead>,
    revoke: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({
        path: `/api/v1/grading/policies/exceptions/${id}/revoke`,
        body,
      }) as Promise<PolicyExceptionRead>,
  };
}

export function policyFields(policy: Pick<ApprovedPolicyRead, "snapshot">) {
  const draft = policy.snapshot.draft as Record<string, unknown> | undefined;
  const rules = policy.snapshot.constraints as Record<string, unknown> | undefined;
  return {
    title: typeof draft?.title === "string" ? draft.title : "",
    text: typeof draft?.policy_text === "string" ? draft.policy_text : "",
    source:
      typeof draft?.source_document_reference === "string" ? draft.source_document_reference : "",
    severity: rules?.severity,
    min: String(rules?.min_weight ?? ""),
    max: String(rules?.max_weight ?? ""),
    values: Array.isArray(rules?.allowed_values) ? rules.allowed_values.map(String) : [],
  };
}
