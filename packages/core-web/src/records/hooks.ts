import type { Row } from "./types";

import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import { getAccountDirectory } from "../access/api";
import { useAuthUser } from "../auth/store";
import { listAllRows, workspaceKey } from "./api";
import { useRecordCatalog } from "./catalog";
import { rowLabel } from "./format";
import { recordQueries } from "./queries";

export function usePermissions() {
  const user = useAuthUser();
  return (permission: string) =>
    !user?.must_change_password && !!user?.permissions?.includes(permission);
}
export function useWorkspaceRefresh() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: workspaceKey });
}
export function useRecordOptions(id: string) {
  const { resources } = useRecordCatalog();
  const can = usePermissions();
  const resource = resources.find((item) => item.id === id);
  const allowed = can(id === "users" ? "users.manage" : (resource?.permission ?? ""));
  const query = useQuery({
    queryKey:
      id === "users"
        ? recordQueries.directory().queryKey
        : resource
          ? recordQueries.all(resource).queryKey
          : ["unavailable-record-options", id],
    queryFn: async ({ signal }): Promise<Row[]> =>
      id === "users" ? getAccountDirectory(signal) : resource ? listAllRows(resource, signal) : [],
    enabled: allowed,
  });
  return { ...query, allowed, rows: query.data ?? [] };
}

export function useReferenceNames(references: string[]) {
  const { resources, getResource } = useRecordCatalog();
  const can = usePermissions();
  const user = useAuthUser();
  const sources: string[] = [];
  const visited = new Set<string>();
  const include = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    const resource = resources.find((item) => item.id === id);
    if (!can(id === "users" ? "users.manage" : (resource?.permission ?? ""))) return;
    for (const dependency of resource?.labelReferences ?? []) include(dependency);
    sources.push(id);
  };
  references.forEach(include);
  const queries = useQueries({
    queries: sources.map((id) => ({
      ...(id === "users" ? recordQueries.directory() : recordQueries.all(getResource(id))),
    })),
  });
  const names: Record<string, Record<string, string>> = {};
  sources.forEach((id, index) => {
    names[id] = Object.fromEntries(
      (queries[index]?.data ?? []).map((row) => [
        String(
          row.id ??
            ("code" in row ? row.code : undefined) ??
            ("group_id" in row ? row.group_id : undefined),
        ),
        id === "users" ? rowLabel(row) : (getResource(id).getLabel?.(row, names) ?? rowLabel(row)),
      ]),
    );
  });
  if (user) names.users = { ...names.users, [user.id]: rowLabel(user) };
  return names;
}
