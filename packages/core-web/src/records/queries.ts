import type { UserRead } from "@bod/api-client/types.gen";
import type { ResourceDefinition, Row } from "./types";

import { queryOptions, skipToken } from "@tanstack/react-query";

import { getAccountDirectory, getAccountPage } from "../access/api";
import { i18n } from "../i18n/runtime";
import { listAllRows, listRows, request, resourcePath, workspaceKey } from "./api";

/** A complete collection has the same cache entry in every screen that reads it. */
export const recordQueries = {
  all: (resource: ResourceDefinition, filters: Record<string, string | number> = {}) =>
    queryOptions<Row[]>({
      queryKey: [...workspaceKey, "all-records", resource.id, filters],
      queryFn: ({ signal }) => listAllRows(resource, signal, filters),
    }),
  item: (resource: ResourceDefinition, row?: Row | null, editing = false) => {
    const path = row && !resource.detailFromList ? resourcePath(resource, row) : null;
    return queryOptions({
      queryKey: [...workspaceKey, "record", resource.id, path],
      queryFn: path
        ? async ({ signal }) => {
            const result = await request<Row>("GET", path, { signal });
            if (!result || resourcePath(resource, result) !== path)
              throw new Error(i18n.t("core:copy.recordMismatch"));
            return result;
          }
        : skipToken,
      // pri uprave zustavaji vychozi data formulare stejna az do zavreni
      enabled: (query) => !!path && (!editing || query.state.data === undefined),
      gcTime: 0,
      staleTime: 0,
    });
  },
  page: (resource: ResourceDefinition | undefined, offset: number) =>
    queryOptions<Row[]>({
      queryKey: resource
        ? [...workspaceKey, "reference", resource.id, offset]
        : [...workspaceKey, "account-directory", "page", offset],
      queryFn: async ({ signal }): Promise<Row[]> =>
        resource ? listRows(resource, offset, signal) : getAccountPage(offset, signal),
    }),
  directory: () =>
    queryOptions<UserRead[]>({
      queryKey: [...workspaceKey, "account-directory"],
      queryFn: ({ signal }) => getAccountDirectory(signal),
    }),
};
