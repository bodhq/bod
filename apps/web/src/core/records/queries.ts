import type { ResourceDefinition } from "./types";

import { queryOptions } from "@tanstack/react-query";

import { getAccountDirectory } from "@/core/access/api";

import { listAllRows, workspaceKey } from "./api";

/** A complete collection has the same cache entry in every screen that reads it. */
export const recordQueries = {
  all: (resource: ResourceDefinition, filters: Record<string, string | number> = {}) =>
    queryOptions({
      queryKey: [...workspaceKey, "all-records", resource.id, filters],
      queryFn: ({ signal }) => listAllRows(resource, signal, filters),
    }),
  directory: () =>
    queryOptions({
      queryKey: [...workspaceKey, "account-directory"],
      queryFn: ({ signal }) => getAccountDirectory(signal),
    }),
};
