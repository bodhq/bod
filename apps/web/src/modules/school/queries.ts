import { myChildrenApiV1SchoolMyChildrenGet } from "@bod/api-client/sdk.gen";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "@/core/api/client";
import { apiData } from "@/core/api/result";
import { workspaceKey } from "@/core/records/api";

export const schoolQueries = {
  children: () =>
    queryOptions({
      queryKey: [...workspaceKey, "my-children"],
      queryFn: async ({ signal }) =>
        apiData(await myChildrenApiV1SchoolMyChildrenGet({ client: apiClient, signal })),
    }),
};
