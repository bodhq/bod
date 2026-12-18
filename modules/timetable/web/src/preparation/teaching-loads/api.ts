import type { ConfirmWorkloads, WorkloadResult, Workloads } from "@bod/api-client";

import { request, useDomainCommand } from "@bod/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useWorkloadBatch(plan: string) {
  const client = useQueryClient();
  const command = useDomainCommand("module-records");
  const preview = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: (body: Workloads) =>
      request<WorkloadResult>(
        "POST",
        `/api/v1/timetable/teaching-plans/${plan}/workloads/preview`,
        { body },
      ),
  });
  return {
    preview,
    apply: async (body: Omit<ConfirmWorkloads, "command_id">) => {
      await command.mutateAsync({
        path: `/api/v1/timetable/teaching-plans/${plan}/workloads/confirm`,
        body,
      });
      await client.invalidateQueries({ queryKey: ["timetable"] });
    },
  };
}
