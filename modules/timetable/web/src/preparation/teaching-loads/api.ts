import type { ConfirmWorkloads, WorkloadResult, Workloads } from "@bod/api-client";

import { recordQueries, request, useDomainCommand, useRecordCatalog } from "@bod/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useWorkloadBatch(plan: string) {
  const client = useQueryClient();
  const { getResource } = useRecordCatalog();
  const command = useDomainCommand("module-records");
  const preview = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async (body: Workloads) => {
      const result = await request<WorkloadResult>(
        "POST",
        `/api/v1/timetable/teaching-plans/${plan}/workloads/preview`,
        { body },
      );
      // nahled vraci revizi, nikoli puvodni hodnoty pro porovnani
      await Promise.all(
        ["teaching_assignments", "teaching_assignment_weeks"].map((id) =>
          client.fetchQuery({
            ...recordQueries.all(
              getResource(id),
              id === "teaching_assignments" ? { teaching_plan_id: plan } : {},
            ),
            staleTime: 0,
          }),
        ),
      );
      return result;
    },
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
