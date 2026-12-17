import type {
  ConfirmRoleChanges,
  PersonCreate,
  PersonRead,
  PersonRoleWrite,
  PersonUpdate,
  RoleChanges,
} from "@bod/api-client";

import {
  listPeopleApiV1PeopleGet,
  previewRolesApiV1SchoolPeopleRolesPreviewPost,
  readPersonApiV1PeoplePersonIdGet,
  readRolesApiV1SchoolPeoplePersonIdRolesGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, recentListOptions, useDomainCommand, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

const people = "/api/v1/people";
const school = "/api/v1/school/people";
export const peopleQueries = {
  list: (q: string, offset: number) =>
    queryOptions({
      queryKey: [...workspaceKey, "people", q, offset],
      ...recentListOptions,
      queryFn: async ({ signal }) =>
        apiData(
          await listPeopleApiV1PeopleGet({
            client: apiClient,
            signal,
            query: { q, offset, limit: 30 },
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
    create: (body: Omit<PersonCreate, "command_id">) =>
      command.mutateAsync({ path: people, body }) as Promise<PersonRead>,
    edit: (id: string, body: Omit<PersonUpdate, "command_id">) =>
      command.mutateAsync({ method: "PUT", path: `${people}/${id}`, body }) as Promise<PersonRead>,
    roles: (id: string, body: Omit<PersonRoleWrite, "command_id">) =>
      command.mutateAsync({ method: "PUT", path: `${school}/${id}/roles`, body }),
    batch: (body: Omit<ConfirmRoleChanges, "command_id">) =>
      command.mutateAsync({ path: `${school}/roles/confirm`, body }),
  };
}
