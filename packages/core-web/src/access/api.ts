import type { UserCreate } from "@bod/api-client/types.gen";

import { createUserApiV1AdminUsersPost, usersApiV1AdminUsersGet } from "@bod/api-client/sdk.gen";

import { apiClient } from "../api/client";
import { collectPages, PAGE_SIZE } from "../api/pagination";
import { apiData } from "../api/result";

export async function createAccount(body: UserCreate) {
  return apiData(await createUserApiV1AdminUsersPost({ client: apiClient, body }));
}

// Collection endpoints currently expose paging, not server-side filtering.
export async function getAccountDirectory(signal: AbortSignal) {
  return collectPages((offset) => getPage(offset, signal), signal);
}

async function getPage(offset: number, signal: AbortSignal) {
  return apiData(
    await usersApiV1AdminUsersGet({
      client: apiClient,
      signal,
      query: { offset, limit: PAGE_SIZE },
    }),
  );
}
