import { communityModulesApiV1SystemCommunityGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

// samostatna data jedne relace nikdy nevstupuji do seznamu spustitelnych agend
export function schoolCommunityQuery(session: number) {
  return queryOptions({
    queryKey: ["system", "school-community", session],
    queryFn: async ({ signal }) =>
      apiData(
        await communityModulesApiV1SystemCommunityGet({
          client: apiClient,
          signal,
        }),
      ),
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 30_000,
    retry: false,
  });
}
