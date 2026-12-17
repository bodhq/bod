import { usePermissions } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { useOverviewApis } from "../api";

export function useExcuseTasks() {
  const { classbook } = useOverviewApis();
  const can = usePermissions();
  const query = useQuery({
    ...(classbook?.classbookQueries.inbox() ?? { queryKey: ["overview", "no-inbox"] }),
    enabled: !!classbook && can("attendance.excuse"),
  });
  return { query, requests: query.data ?? [] };
}
