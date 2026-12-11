import { usePermissions } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useOverviewApis } from "../api";

export function useExcuseTasks() {
  const {
    classbook: { classbookQueries },
  } = useOverviewApis();
  const can = usePermissions();
  const enabled = can("attendance.excuse");
  const query = useQuery({
    ...classbookQueries.inbox(),
    enabled,
  });
  const requests = query.data ?? [];
  return { enabled, query, requests };
}
