import { classbookQueries } from "@bod/classbook";
import { usePermissions } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export function useExcuseTasks() {
  const can = usePermissions();
  const enabled = can("attendance.excuse");
  const query = useQuery({
    ...classbookQueries.inbox(),
    enabled,
  });
  const requests = query.data ?? [];
  return { enabled, query, requests };
}
