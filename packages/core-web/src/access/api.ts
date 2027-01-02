import type { AccountRoleRead, UserCreate } from "@bod/api-client/types.gen";

import {
  auditApiV1AdminAuditGet,
  createUserApiV1AdminUsersPost,
  userApiV1AdminUsersUserIdGet,
  userDirectoryApiV1AdminUserDirectoryGet,
  usersApiV1AdminUsersGet,
} from "@bod/api-client/sdk.gen";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "../api/client";
import { collectPages, PAGE_SIZE } from "../api/pagination";
import { apiData } from "../api/result";
import { request } from "../records/api";
import { auditMetadata } from "./audit";

export async function getAuditPage(offset: number, signal: AbortSignal) {
  const events = apiData(
    await auditApiV1AdminAuditGet({
      client: apiClient,
      signal,
      query: { offset, limit: PAGE_SIZE },
    }),
  );
  return events.map(auditMetadata);
}

export function accountRoleQuery(id: string) {
  return {
    queryKey: ["access", "account-roles", id],
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      request<AccountRoleRead>("GET", `/api/v1/accounts/${id}/roles`, { signal }),
  };
}

export async function createAccount(body: UserCreate) {
  return apiData(await createUserApiV1AdminUsersPost({ client: apiClient, body }));
}

export async function getAccount(id: string, signal: AbortSignal) {
  const result = await userApiV1AdminUsersUserIdGet({
    client: apiClient,
    signal,
    path: { user_id: id },
  });
  return result.response?.status === 404 ? null : apiData(result);
}

export async function getAccountDirectory(signal: AbortSignal) {
  return collectPages((offset) => getAccountPage(offset, signal), signal);
}

export async function getAccountPage(offset: number, signal: AbortSignal) {
  return apiData(
    await usersApiV1AdminUsersGet({
      client: apiClient,
      signal,
      query: { offset, limit: PAGE_SIZE },
    }),
  );
}

export const activeAccountChoices = (search: string, offset: number) =>
  queryOptions({
    queryKey: ["access", "users", "active-choices", search, offset],
    enabled: !!search,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const page = apiData(
        await userDirectoryApiV1AdminUserDirectoryGet({
          client: apiClient,
          signal,
          query: { search, offset, active: true, limit: PAGE_SIZE },
        }),
      );
      return page.items.map((row) => ({
        id: row.id,
        name:
          row.display_name ||
          [row.first_name, row.last_name].filter(Boolean).join(" ") ||
          row.username,
        username: row.username,
      }));
    },
  });
