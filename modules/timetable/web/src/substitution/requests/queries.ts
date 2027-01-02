import type { ChangeRequestRead } from "@bod/api-client";

import { requireValue, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

import { requestApi } from "./api";
import { compareRequest } from "./comparison";

export function requestComparison(request?: ChangeRequestRead) {
  return queryOptions({
    queryKey: [
      ...workspaceKey,
      "substitution-request-context",
      request?.id,
      request?.status,
      request?.revision,
    ],
    enabled: !!request,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const row = requireValue(request);
      const context = await requestApi.requestContext(row.id, signal);
      const rows =
        context.request.id === row.id && context.request.revision === row.revision
          ? compareRequest(context, row.changes)
          : null;
      return { ...context, rows };
    },
  });
}
