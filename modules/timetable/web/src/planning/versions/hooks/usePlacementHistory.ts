import type { OperationRead } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  dateLabel,
  useAuthUser,
  useConfirm,
  usePagedRows,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { versionApi } from "../api";

export function usePlacementHistory(model: ReturnType<typeof useTimetableStudio>) {
  const { t } = useTranslation("timetable");
  const user = useAuthUser();
  const confirm = useConfirm();
  const command = usePlanningCommand();
  const refresh = useWorkspaceRefresh();
  const [scope, setScope] = useState<"own" | "variant">("variant");
  const pageSize = 20;
  const query = usePagedRows(
    (offset) => ({
      queryKey: [...workspaceKey, "planning-operations", model.version.id, scope, offset],
      queryFn: ({ signal }) =>
        versionApi.operations({
          path: { version_id: String(model.version.id) },
          query: { offset, limit: pageSize, scope },
          signal,
        }),
    }),
    pageSize,
  );
  const undo = useMutation({
    mutationFn: ({ id, revision }: { id: string; revision: string }) =>
      command(`undo:${id}`, revision, {}, (body) =>
        versionApi.undo({ path: { operation_id: id }, body }),
      ),
    onSuccess: async () => {
      await refresh();
    },
  });
  const assignments = new Map(model.assignments.map((row) => [row.id, row]));
  const revision = model.data.overview?.revision;
  const rows = (query.data ?? []).map((row: OperationRead) => {
    const { summary } = row;
    const items = summary.teaching_assignment_ids.map((id) => {
      const match = assignments.get(id);
      return {
        id,
        label: match
          ? t("studio.assignmentLabel", {
              subject: model.subject(match),
              group: model.group(match),
              teacher: model.name(match.teacher_id, "users", t("studio.teacher")),
            })
          : t("commands.unknownAssignment"),
      };
    });
    const cycle = model.weeks
      .filter((week) => summary.cycle_week_ids.includes(week.id))
      .map((week) => t("loads.week", { code: week.code }))
      .join(", ");
    const date = row.applied_at ?? row.created_at;
    const changes = t("commands.changeSummary", {
      added: summary.added_entries,
      changed: summary.changed_entries,
      removed: summary.removed_entries,
    });
    const canUndo = model.writable && row.actor_id === user?.id && row.status === "applied";
    return {
      row,
      date,
      items,
      changes,
      cycle,
      requestUndo:
        canUndo && revision
          ? () =>
              confirm({
                title: t("commands.undo"),
                description: t("commands.confirmUndo", {
                  date: dateLabel(date, true),
                  changes,
                  hint: t("commands.undoHint"),
                }),
                confirmLabel: t("commands.undo"),
                feedback: "saved",
                onConfirm: () => undo.mutateAsync({ id: row.id, revision }),
              })
          : undefined,
    };
  });
  return { query, rows, scope, setScope, undo, refresh };
}
