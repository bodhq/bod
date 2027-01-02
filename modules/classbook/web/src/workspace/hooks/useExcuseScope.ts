import {
  completenessChoicesApiV1ClassbookCompletenessChoicesGet,
  listDelegationsApiV1ClassbookTeacherDelegationsGet,
} from "@bod/api-client/sdk.gen";
import { zListDelegationsApiV1ClassbookTeacherDelegationsGetQuery as listDelegationsQuery } from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  collectPages,
  maxPageSize,
  useAuthStore,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useQuery } from "@tanstack/react-query";

export type ExcuseScope = "none" | "read" | "decide" | "own";

export function delegationScope(
  grants: readonly { active: boolean; can_decide: boolean; can_view_reason: boolean }[],
): ExcuseScope {
  if (grants.some((grant) => grant.active && grant.can_decide)) return "decide";
  return grants.some((grant) => grant.active && grant.can_view_reason) ? "read" : "none";
}

export function useExcuseScope(enabled: boolean) {
  const session = useAuthStore((state) => state.sessionVersion);
  return useQuery({ ...excuseScopeQuery(session), enabled });
}

export function excuseScopeQuery(session: number) {
  return queryOptions<{ scope: ExcuseScope; refresh: number }>({
    queryKey: [...workspaceKey, "classbook-excuse-scope", session],
    staleTime: 15000,
    gcTime: 0,
    refetchOnWindowFocus: "always",
    refetchInterval: (query) => query.state.data?.refresh ?? 60000,
    queryFn: async ({ signal }) => {
      // Počet čekajících žádostí nevypovídá o třídnictví.
      const classes = apiData(
        await completenessChoicesApiV1ClassbookCompletenessChoicesGet({
          client: apiClient,
          signal,
          query: { offset: 0, limit: 1 },
        }),
      );
      if (classes.length) return { scope: "own" as const, refresh: 60000 };
      const grants = await collectPages(
        async (offset, limit) =>
          apiData(
            await listDelegationsApiV1ClassbookTeacherDelegationsGet({
              client: apiClient,
              signal,
              query: { offset, limit },
            }),
          ),
        signal,
        { pageSize: maxPageSize(listDelegationsQuery) },
      );
      let refresh = 60000;
      for (const grant of grants) {
        if (grant.revoked_at) continue;
        const remaining = Date.parse(grant.active ? grant.ends_at : grant.starts_at) - Date.now();
        if (remaining > 0) refresh = Math.min(refresh, remaining + 500);
      }
      return { scope: delegationScope(grants), refresh };
    },
  });
}
