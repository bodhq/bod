import type { ConfirmWorkloads, WorkloadResult, Workloads } from "@bod/api-client";

import { zConfirmWorkloads, zWorkloadResult } from "@bod/api-client/zod.gen";
import {
  recordQueries,
  request,
  useDomainCommand,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useWorkloadBatch(plan: string) {
  const { t } = useTranslation("timetable");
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
      if (
        !zWorkloadResult.safeParse(result).success ||
        !zConfirmWorkloads.shape.expected_revision.safeParse(result.preview_revision).success ||
        result.assignment_ids.length ||
        (result.confirmation_available && result.blocked_row !== null)
      )
        throw new Error(t("commands.changed"));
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
      const path = `/api/v1/timetable/teaching-plans/${plan}/workloads/confirm`;
      await command.mutateAsync({
        key: [path],
        body,
        execute: async (command_id) => {
          const saved = await request<WorkloadResult>("POST", path, {
            body: { ...body, command_id },
          });
          if (
            !zWorkloadResult.safeParse(saved).success ||
            !saved.confirmation_available ||
            saved.blocked_row !== null ||
            saved.preview_revision !== body.expected_revision ||
            saved.assignment_ids.length !== body.changes.length ||
            body.changes.some((change, i) => change.assignment_id !== saved.assignment_ids[i])
          )
            throw new Error(t("commands.changed"));
          return saved;
        },
      });
      await client.invalidateQueries({ queryKey: ["timetable"] });
    },
  };
}
