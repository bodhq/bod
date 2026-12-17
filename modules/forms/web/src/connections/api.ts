import { readContextApiV1FormsVersionsVersionIdContextGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiNullableData } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const formContextQuery = (id: string) =>
  queryOptions({
    queryKey: ["forms", "context", id],
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const result = await readContextApiV1FormsVersionsVersionIdContextGet({
        client: apiClient,
        path: { version_id: id },
        signal,
      });
      return apiNullableData(result);
    },
  });
