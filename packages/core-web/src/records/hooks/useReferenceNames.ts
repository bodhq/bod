import { useQueries } from "@tanstack/react-query";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { personIdFor, useAuthUser } from "../../auth/store";
import { useRecordCatalog } from "../catalog";
import { rowLabel } from "../format";
import { recordQueries } from "../queries";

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
    if (id === "users" && names.users) {
      for (const account of queries[index]?.data ?? []) {
        if ("person_id" in account && typeof account.person_id === "string")
          names.users[account.person_id] = rowLabel(account);
      }
    }
  });
  if (user)
    names.users = {
      ...names.users,
      [user.id]: rowLabel(user),
      [personIdFor(user)]: rowLabel(user),
    };
  return names;
}
