import type { SchoolChildRead } from "@bod/api-client";

import { type ApiError, useAuthUser, usePermissions, workspaceKey } from "@bod/core";
import { type UseQueryResult, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { schoolRole } from "../../workspace/roles";
import { schoolQueries } from "../queries";

export function useChildren(source?: {
  permission: string;
  query: ReturnType<typeof schoolQueries.children>;
}) {
  const user = useAuthUser();
  const cache = useQueryClient();
  const parent = schoolRole(user) === "parent";
  const can = usePermissions();
  const scoped = source && can(source.permission) ? source : undefined;
  const enabled = parent && can(scoped?.permission ?? "profile.self.read");
  const children = useQuery({
    ...(scoped?.query ?? schoolQueries.children()),
    enabled,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });
  const { data, refetch } = children;
  useEffect(() => {
    if (!enabled || !data?.length) return;
    // server mohl odvolat pristup i v prubehu prace s otevrenou agendou
    return cache.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "error") return;
      if ((event.action.error as ApiError).status !== 403) return;
      const key = event.query.queryKey;
      if (key[0] === workspaceKey[0] && data.some((child) => key.includes(child.student_id))) {
        void refetch({ cancelRefetch: false });
      }
    });
  }, [cache, enabled, data, refetch]);
  const available = childOptions(children) ?? [];
  return { parent, children, available };
}

export function childOptions(query: UseQueryResult<SchoolChildRead[]>) {
  if (!query.isEnabled || query.isError) return [];
  return query.isFetchedAfterMount ? query.data : undefined;
}
