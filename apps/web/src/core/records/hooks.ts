"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";

import { useAuthUser } from "@/core/auth/store";
import { workspaceKey } from "@/core/records/api";
import { useRecordCatalog } from "@/core/records/catalog";
import { rowLabel } from "@/core/records/format";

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
export function useReferenceNames(references: string[]) {
  const { resources, getResource } = useRecordCatalog();
  const can = usePermissions();
  const user = useAuthUser();
  const sources = [...new Set(references)].filter((id) =>
    can(
      id === "users"
        ? "users.manage"
        : (resources.find((resource) => resource.id === id)?.permission ?? ""),
    ),
  );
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
        rowLabel(row),
      ]),
    );
  });
  if (user) names.users = { ...names.users, [user.id]: rowLabel(user) };
  return names;
}
