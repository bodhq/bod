import type {
  AccountIssueCommand,
  AccountIssuePreview,
  AccountIssuePreviewRequest,
  AccountIssueResult,
  ChangeStudentAccount,
  ConfirmInput,
  CorrectStudentName,
  ExistingStudentCreate,
  InvitationHandoff,
  InvitationRead,
  IssuedBatch,
  Preview,
  RegistryMembershipContext,
  RegistryStudentCreate,
  RegistryStudentRead,
  RepairConfirm,
  RepairPlan,
  RepairRequest,
  Result,
  RevisionCommand,
  SchoolContext,
  StudentAccount,
} from "@bod/api-client";
import type { ApiError } from "@bod/core";

import {
  listStudentsApiV1RegistryStudentsGet,
  previewRepairApiV1RegistryStudentsStudentIdAccountRepairPreviewPost,
  readStudentApiV1RegistryStudentsStudentIdGet,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  collectPages,
  recentListOptions,
  request,
  useAuthStore,
  useDomainCommand,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

const path = "/api/v1/registry";
export const previewStudentAccounts = (body: AccountIssuePreviewRequest) =>
  request<AccountIssuePreview>("POST", "/api/v1/accounts/issue-preview", { body });
export const invitationHandoff = (id: string) =>
  request<InvitationHandoff>("GET", `/api/v1/accounts/invitations/${id}/handoff`);
export const previewRepair = async (student_id: string, body: RepairRequest) =>
  apiData(
    await previewRepairApiV1RegistryStudentsStudentIdAccountRepairPreviewPost({
      client: apiClient,
      path: { student_id },
      body,
    }),
  );
export const linkStates = ["missing", "unconfirmed", "confirmed", "conflict"] as const;
export const registryQueries = {
  links: (q: string, filter: string, page: number) =>
    queryOptions({
      queryKey: [...workspaceKey, "registry-links", q, filter, page],
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const link_state = linkStates.find((value) => value === filter);
        const totals = new Map<string, number>();
        const load = async (offset: number, limit: number) => {
          const response = await listStudentsApiV1RegistryStudentsGet({
            client: apiClient,
            signal,
            query: { metadata_only: true, q, offset, limit, link_state },
          });
          const items = apiData(response);
          if (offset === page)
            for (const state of linkStates) {
              const count = response.response?.headers.get(`X-Link-${state}`);
              if (count != null) totals.set(state, Number(count));
            }
          return items;
        };
        // souhrnna kontrola jmen a hromadny vyber bez uctu pracuji napric strankami
        const local = filter === "different" || filter === "missing";
        const rows = local ? await collectPages(load, signal) : await load(page, 30);
        const total = link_state
          ? totals.get(link_state)
          : totals.size
            ? [...totals.values()].reduce((sum, n) => sum + n, 0)
            : undefined;
        return { rows, totals, total };
      },
    }),

  student: (student_id: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "registry-student", student_id],
      enabled: !!student_id,
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await readStudentApiV1RegistryStudentsStudentIdGet({
            client: apiClient,
            path: { student_id },
            signal,
          }),
        ),
    }),
  invitations: (q: string, status: InvitationRead["status"], offset: number) =>
    queryOptions({
      queryKey: [...workspaceKey, "invitations", q, status, offset],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<InvitationRead[]>("GET", "/api/v1/accounts/invitations", {
          signal,
          query: { q, status, pending_only: "false", offset, limit: 20 },
        }),
    }),
  batches: (offset: number) =>
    queryOptions({
      queryKey: [...workspaceKey, "issued-batches", offset],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<IssuedBatch[]>("GET", "/api/v1/accounts/issued-batches", {
          signal,
          query: { offset, limit: 20 },
        }),
    }),
  invitation: (id: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "student-invitation", id],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<InvitationRead>("GET", `/api/v1/accounts/invitations/${id}`, { signal }),
    }),
  students: (
    metadataOnly = false,
    q = "",
    scope: { school_year_id?: string; class_id?: string } = {},
  ) =>
    queryOptions({
      queryKey: [...workspaceKey, "registry-students", metadataOnly, q, scope],
      ...(metadataOnly && !q ? recentListOptions : { gcTime: 0 }),
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await listStudentsApiV1RegistryStudentsGet({
                client: apiClient,
                signal,
                query: { offset, limit, metadata_only: metadataOnly, q, ...scope },
              }),
            ),
          signal,
        ),
    }),
  accounts: (search: string, offset: number) =>
    queryOptions({
      queryKey: [...workspaceKey, "registry-accounts", search, offset],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<StudentAccount[]>("GET", `${path}/reconciliation/accounts`, {
          signal,
          query: {
            linked: "false",
            ...(search.trim() ? { search: search.trim() } : {}),
            offset,
            limit: 20,
          },
        }),
    }),
  memberships: (student: string, enabled: boolean) =>
    queryOptions({
      queryKey: [...workspaceKey, "registry-memberships", student],
      gcTime: 0,
      enabled,
      queryFn: ({ signal }) =>
        request<RegistryMembershipContext>(
          "GET",
          `${path}/reconciliation/students/${student}/memberships`,
          { signal },
        ),
    }),
};
export const previewRegistry = (account_ids: string[]) =>
  request<Preview>("POST", `${path}/reconciliation/preview`, { body: { account_ids } });
export const registrySchoolContext = (account_ids: string[]) =>
  request<SchoolContext>("POST", `${path}/reconciliation/school-context`, {
    body: { account_ids },
  });
export function useRegistryActions() {
  const command = useDomainCommand("module-records");
  const cache = useQueryClient();
  const version = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation("school");
  const checkSession = () => {
    if (version !== useAuthStore.getState().sessionVersion)
      throw new Error(t("registry.sessionChanged"));
  };
  const send = async <T>(
    method: "POST" | "PATCH",
    url: string,
    body: Record<string, unknown>,
  ): Promise<T> => {
    checkSession();
    try {
      const result = await command.mutateAsync({ method, path: url, body });
      checkSession();
      void cache.invalidateQueries({ queryKey: ["access", "users"] });
      return result as T;
    } catch (error) {
      const failure = error as ApiError;
      const key =
        failure.code === "RESOURCE_CONFLICT"
          ? "registry.stale"
          : failure.code === "VALIDATION_ERROR"
            ? "registry.invalid"
            : null;
      if (!key) throw error;
      throw Object.assign(new Error(t(key), { cause: error }), {
        code: failure.code,
        reason: failure.reason,
        context: failure.context,
        status: failure.status,
      });
    }
  };
  return {
    checkSession,
    issue: (body: Omit<AccountIssueCommand, "command_id">) =>
      send<AccountIssueResult>("POST", "/api/v1/accounts/issue", body),
    revoke: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      send<InvitationRead>("POST", `/api/v1/accounts/invitations/${id}/revoke`, body),
    repair: (id: string, body: Omit<RepairConfirm, "command_id">) =>
      send<RepairPlan>("POST", `${path}/students/${id}/account-repair/confirm`, body),
    create: (
      body: Omit<RegistryStudentCreate, "command_id"> | Omit<ExistingStudentCreate, "command_id">,
    ) => send<RegistryStudentRead>("POST", `${path}/students`, body),
    correct: (id: string, body: Omit<CorrectStudentName, "command_id">) =>
      send<RegistryStudentRead>("PATCH", `${path}/students/${id}`, body),
    link: (id: string, body: Omit<ChangeStudentAccount, "command_id">) =>
      send<RegistryStudentRead>("POST", `${path}/students/${id}/account`, body),
    reconcile: (body: Omit<ConfirmInput, "command_id">) =>
      send<Result>("POST", `${path}/reconciliation/confirm`, body),
  };
}
