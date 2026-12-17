import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Button,
  DateBadge,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  useAuthUser,
  useConfirm,
  useTranslation,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { versionApi } from "../api";

export function PlacementHistory({
  model,
  onClose,
  embedded = false,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onClose: () => void;
  embedded?: boolean;
}) {
  const { t } = useTranslation("timetable"),
    command = usePlanningCommand(),
    confirm = useConfirm(),
    refresh = useWorkspaceRefresh();
  const user = useAuthUser();
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(model.data.overview?.revision ?? "");
  const query = useQuery({
    queryKey: [...workspaceKey, "planning-operations", model.version.id, "variant", offset],
    queryFn: ({ signal }) =>
      versionApi.operations({
        path: { version_id: String(model.version.id) },
        query: { offset, limit: 20, scope: "variant" },
        signal,
      }),
  });
  const undo = useMutation({
    mutationFn: ({ id, revision }: { id: string; revision: string }) =>
      command(`undo:${id}`, revision, {}, (body) =>
        versionApi.undo({ path: { operation_id: id }, body }),
      ),
    onSuccess: async (result) => {
      setRevision(result.revision);
      await refresh();
      await query.refetch();
    },
  });
  const content = (
    <div className="ui-stack">
      <p>{t("commands.variantHistoryHint")}</p>
      {query.isPending ? (
        <LoadingState>{t("review.loading")}</LoadingState>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !query.data.length ? (
        <EmptyState title={t("commands.historyEmpty")} />
      ) : (
        <>
          <ul className="ui-plain-list">
            {query.data.map((row) => (
              <RecordRow
                key={row.id}
                title={t(
                  row.status === "applied"
                    ? "commands.applied"
                    : row.status === "undone"
                      ? "commands.undone"
                      : "commands.savedPreview",
                )}
                metadata={<DateBadge value={row.applied_at ?? row.created_at} />}
                actions={
                  model.writable &&
                  row.actor_id === user?.id &&
                  row.status === "applied" && (
                    <Button
                      variant="secondary"
                      disabled={undo.isPending}
                      onClick={async () => {
                        confirm({
                          title: t("commands.undo"),
                          description: t("commands.undoHint"),
                          confirmLabel: t("commands.undo"),
                          onConfirm: () =>
                            undo.mutateAsync({
                              id: row.id,
                              revision,
                            }),
                        });
                      }}
                    >
                      {t("commands.undo")}
                    </Button>
                  )
                }
              >
                <DetailList
                  items={[
                    { key: "author", label: t("commands.author"), value: row.actor_name },
                    {
                      key: "changes",
                      label: t("commands.changes"),
                      value: t("commands.changeSummary", {
                        added: row.summary.added_entries,
                        changed: row.summary.changed_entries,
                        removed: row.summary.removed_entries,
                      }),
                    },
                  ]}
                />
              </RecordRow>
            ))}
          </ul>
          <Pagination
            offset={offset}
            pageSize={20}
            count={query.data.length}
            onChange={setOffset}
          />
        </>
      )}
      {undo.isError && <ErrorState error={undo.error} />}
    </div>
  );
  return embedded ? (
    <Panel className="ui-stack">
      <PanelHeader title={t("commands.history")} />
      {content}
    </Panel>
  ) : (
    <Dialog open title={t("commands.history")} onClose={onClose} busy={undo.isPending} showCancel>
      {content}
    </Dialog>
  );
}
