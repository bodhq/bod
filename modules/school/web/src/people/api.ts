import type {
  ConfirmRoleChanges,
  PersonChoice,
  PersonCreate,
  PersonRead,
  PersonRoleWrite,
  PersonUpdate,
  RoleChanges,
  SchoolPersonCreate,
  SearchPeopleApiV1SchoolPeopleGetData,
} from "@bod/api-client";

import {
  personContextApiV1SchoolPeoplePersonIdContextGet,
  possibleMatchesApiV1SchoolPeopleMatchesGet,
  previewRolesApiV1SchoolPeopleRolesPreviewPost,
  readPersonApiV1PeoplePersonIdGet,
  readRolesApiV1SchoolPeoplePersonIdRolesGet,
  searchPeopleApiV1SchoolPeopleGet,
} from "@bod/api-client/sdk.gen";
import { zSearchPeopleApiV1SchoolPeopleGetQuery as searchPeopleQuery } from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  collectPages,
  maxPageSize,
  recentListOptions,
  useDomainCommand,
  workspaceKey,
} from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

const people = "/api/v1/people";
const school = "/api/v1/school/people";
type Filters = NonNullable<SearchPeopleApiV1SchoolPeopleGetData["query"]>;
type Purpose = NonNullable<Filters["purpose"]>;

async function listDirectory(query: Filters, signal: AbortSignal) {
  const result = await searchPeopleApiV1SchoolPeopleGet({ client: apiClient, signal, query });
  const items = apiData(result);
  const count = result.response?.headers.get("X-Total-Count");
  return { items, total: count == null ? undefined : Number(count) };
}

export const peopleQueries = {
  list: (
    q: string,
    offset: number,
    purpose: Purpose = "people",
    school_role?: Filters["school_role"],
  ) =>
    queryOptions({
      queryKey: [...workspaceKey, "people", purpose, school_role, q, offset],
      ...recentListOptions,
      queryFn: ({ signal }) =>
        listDirectory({ purpose, school_role, q, offset, limit: 30 }, signal),
    }),
  directory: (filters: Filters) =>
    queryOptions({
      queryKey: [...workspaceKey, "school-people", filters],
      ...recentListOptions,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            (await listDirectory({ ...filters, offset, limit }, signal)).items,
          signal,
          { pageSize: maxPageSize(searchPeopleQuery) },
        ),
    }),
  context: (id: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "person-context", id],
      gcTime: 0,
      refetchOnWindowFocus: false,
      queryFn: async ({ signal }) =>
        apiData(
          await personContextApiV1SchoolPeoplePersonIdContextGet({
            client: apiClient,
            signal,
            path: { person_id: id },
            query: { purpose: "people" },
          }),
        ),
    }),
  matches: (first_name: string, last_name: string, purpose: Purpose, enabled: boolean) =>
    queryOptions({
      queryKey: [...workspaceKey, "school-person-matches", first_name, last_name, purpose],
      enabled: enabled && !!first_name && !!last_name,
      gcTime: 0,
      retry: false,
      queryFn: async ({ signal }) =>
        apiData(
          await possibleMatchesApiV1SchoolPeopleMatchesGet({
            client: apiClient,
            signal,
            query: { first_name, last_name, purpose },
          }),
        ),
    }),
  person: (id: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "person", id],
      gcTime: 0,
      refetchOnWindowFocus: false,
      queryFn: async ({ signal }) =>
        apiData(
          await readPersonApiV1PeoplePersonIdGet({
            client: apiClient,
            signal,
            path: { person_id: id },
          }),
        ),
    }),
  roles: (id: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "school-roles", id],
      gcTime: 0,
      refetchOnWindowFocus: false,
      queryFn: async ({ signal }) =>
        apiData(
          await readRolesApiV1SchoolPeoplePersonIdRolesGet({
            client: apiClient,
            signal,
            path: { person_id: id },
          }),
        ),
    }),
  preview: (body: RoleChanges, enabled: boolean) =>
    queryOptions({
      queryKey: [...workspaceKey, "role-preview", body],
      gcTime: 0,
      refetchOnWindowFocus: false,
      enabled,
      retry: false,
      queryFn: async ({ signal }) =>
        apiData(
          await previewRolesApiV1SchoolPeopleRolesPreviewPost({ client: apiClient, body, signal }),
        ),
    }),
};

export function usePeopleActions() {
  const command = useDomainCommand(workspaceKey[0] ?? "module-records");
  return {
    createBase: (body: Omit<PersonCreate, "command_id">) =>
      command.mutateAsync({ path: people, body }) as Promise<PersonRead>,
    create: (body: Omit<SchoolPersonCreate, "command_id">) =>
      command.mutateAsync({ path: school, body }) as Promise<PersonChoice>,
    edit: (id: string, body: Omit<PersonUpdate, "command_id">) =>
      command.mutateAsync({ method: "PUT", path: `${people}/${id}`, body }) as Promise<PersonRead>,
    roles: (id: string, body: Omit<PersonRoleWrite, "command_id">) =>
      command.mutateAsync({ method: "PUT", path: `${school}/${id}/roles`, body }),
    batch: (body: Omit<ConfirmRoleChanges, "command_id">) =>
      command.mutateAsync({ path: `${school}/roles/confirm`, body }),
  };
}
