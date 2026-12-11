import { workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

import { getVersionOverview } from "./api";
export const versionQueries = {
  overview: (versionId: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "version-overview", versionId],
      queryFn: ({ signal }) => getVersionOverview(versionId, signal),
      enabled: !!versionId,
    }),
};
