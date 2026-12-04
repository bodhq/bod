"use client";
import { useQuery } from "@tanstack/react-query";

import { usePermissions } from "@/core/records/hooks";
import { classbookQueries } from "@/modules/classbook/queries";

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
