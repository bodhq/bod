import { myChildrenApiV1ClassbookMyChildrenGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, workspaceKey } from "@bod/core";
import { useChildren } from "@bod/school";
import { queryOptions } from "@tanstack/react-query";

export function useClassbookChildren() {
  return useChildren({
    permission: "classbook.read",
    query: queryOptions({
      queryKey: [...workspaceKey, "classbook-children"],
      queryFn: async ({ signal }) =>
        apiData(await myChildrenApiV1ClassbookMyChildrenGet({ client: apiClient, signal })),
    }),
  });
}
