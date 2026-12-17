import type { AccountRoleRead, UserCreate } from "@bod/api-client/types.gen";

import {
  createUserApiV1AdminUsersPost,
  userApiV1AdminUsersUserIdGet,
  usersApiV1AdminUsersGet,
} from "@bod/api-client/sdk.gen";

import { apiClient } from "../api/client";
import { collectPages, PAGE_SIZE } from "../api/pagination";
import { apiData } from "../api/result";
import { request } from "../records/api";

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
