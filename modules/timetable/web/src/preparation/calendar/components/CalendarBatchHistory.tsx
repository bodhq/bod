import type { CalendarBatchResult, DayDecision } from "@bod/api-client";

import {
  Badge,
  Button,
  CommandForm,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  InlineNotice,
  LoadingState,
  Panel,
  PanelHeader,
  RecordRow,
  SupportingText,
  toast,
  usePermissions,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { calendarBatchQueries, calendarBatchScope, undoCalendarBatch } from "../api";

export function CalendarBatchHistory({ planId, locked }: { planId: string; locked: boolean }) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const allowed = can("timetable.edit");
  const query = useQuery(calendarBatchQueries.history(planId, allowed));
  const [undoing, setUndoing] = useState<CalendarBatchResult | null>(null);
  const rows = query.data ?? [];
  const revertedIds = useMemo(
    () =>
      new Set(
        rows.filter((batch) => batch.operation === "reverted").map((batch) => batch.batch_id),
      ),
    [rows],
  );
  if (!allowed) return null;
  return (
    <Panel stack="compact">
      <PanelHeader title={t("batches.title")} description={t("batches.description")} />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("batches.empty")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.map((batch) => {
            const canUndo =
              !locked && batch.operation === "applied" && !revertedIds.has(batch.batch_id);
            const title = batch.days[0]?.period.reason ?? t("daysOff.title");
            return (
              <RecordRow
                key={`${batch.batch_id}:${batch.operation}:${batch.recorded_at}`}
                title={title}
                badge={
                  <Badge kind="status" tone={batch.operation === "applied" ? "success" : "neutral"}>
                    {t(batch.operation === "applied" ? "batches.applied" : "batches.reverted")}
                  </Badge>
                }
                actions={
                  canUndo ? (
                    <Button variant="secondary" onClick={() => setUndoing(batch)}>
                      <RotateCcw size={16} aria-hidden="true" />
                      {t("batches.undo")}
                    </Button>
                  ) : undefined
                }
              >
                <DetailList
                  layout="summary"
                  items={[
                    {
                      key: "recorded",
                      label: t("batches.recordedAt"),
                      value: <DateText value={batch.recorded_at} includeTime />,
                    },
                    {
                      key: "count",
                      label: t("batches.daysCount", { count: batch.days.length }),
                      value: (
                        <>
                          {batch.days.slice(0, 4).map((day, index) => (
                            <span key={`${day.calendar_date}:${day.status}`}>
                              {index > 0 && ", "}
                              <DateText value={day.calendar_date} />
                            </span>
                          ))}
                          {batch.days.length > 4 && ` (+${batch.days.length - 4})`}
                        </>
                      ),
                    },
                  ]}
                />
              </RecordRow>
            );
          })}
        </ul>
      )}
      {undoing && (
        <UndoCalendarBatchDialog planId={planId} batch={undoing} onClose={() => setUndoing(null)} />
      )}
    </Panel>
  );
}

function UndoCalendarBatchDialog({
  planId,
  batch,
  onClose,
}: {
  planId: string;
  batch: CalendarBatchResult;
  onClose: () => void;
}) {
  const { t } = useTranslation("timetable");
  const queryClient = useQueryClient();
  const refresh = useWorkspaceRefresh();
  const command = usePlanningCommand();
  const preview = useQuery(calendarBatchQueries.undoPreview(planId, batch.batch_id));
  const data = preview.data;
  const removeCount = data?.counts.remove ?? 0;
  const conflictCount = data?.counts.conflict ?? 0;
  const canConfirm = !!data?.confirmation_available;
  return (
    <CommandForm
      feedback={false}
      presentation="dialog"
      title={t("batches.undoTitle")}
      values={{ batchId: batch.batch_id, revision: data?.revision ?? "" }}
      errorKey={`${batch.batch_id}:${data?.revision ?? ""}`}
      disabled={!canConfirm}
      onClose={onClose}
      submitLabel={t("batches.undoConfirm", { count: removeCount })}
      onSubmit={async () => {
        if (!data || !canConfirm) return;
        await command(
          "calendar.days_off_undo",
          data.revision,
          { teaching_plan_id: planId },
          (body) => undoCalendarBatch(planId, batch.batch_id, body),
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: calendarBatchScope }),
          refresh(),
        ]);
      }}
      onSaved={() => {
        toast.success(t("batches.undone", { count: removeCount }));
        onClose();
      }}
    >
      <SupportingText>{t("batches.undoHint")}</SupportingText>
      {preview.isPending ? (
        <LoadingState />
      ) : preview.error ? (
        <ErrorState error={preview.error} onRetry={() => preview.refetch()} />
      ) : data ? (
        <>
          {conflictCount > 0 && (
            <InlineNotice
              kind="locked"
              title={t("batches.undoTitle")}
              description={t("batches.undoConflict")}
            />
          )}
          <DetailSection title={t("terms.preview")}>
            <DayDecisionList days={data.days} />
          </DetailSection>
        </>
      ) : null}
    </CommandForm>
  );
}

export function DayDecisionList({ days }: { days: DayDecision[] }) {
  const { t } = useTranslation("timetable");
  return (
    <ul className="ui-plain-list">
      {days.map((day) => (
        <li key={`${day.calendar_date}:${day.status}`} className="month-entry">
          <Badge
            kind="status"
            tone={
              day.status === "conflict"
                ? "warning"
                : day.status === "add" || day.status === "remove"
                  ? "info"
                  : "neutral"
            }
          >
            {t(`daysOff.status.${day.status}`)}
          </Badge>
          <span>
            <DateText value={day.calendar_date} /> {day.period.reason}
            {day.detail ? ` (${t(`daysOff.detail.${day.detail}`)})` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
