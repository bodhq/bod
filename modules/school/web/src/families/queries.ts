import { myChildrenApiV1SchoolMyChildrenGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const schoolQueries = {
  children: () =>
    queryOptions({
      queryKey: [...workspaceKey, "my-children"],
      queryFn: async ({ signal }) =>
        apiData(await myChildrenApiV1SchoolMyChildrenGet({ client: apiClient, signal })),
    }),
};
