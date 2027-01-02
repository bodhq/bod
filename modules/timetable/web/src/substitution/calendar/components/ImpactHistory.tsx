import type { TeachingImpactDecision } from "@bod/api-client";

import {
  Button,
  clampPageOffset,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  RecordRow,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { eventImpactQueries, impactLimits } from "../api";
import { RevertImpactForm } from "./ImpactForms";

export function ImpactHistory({
  event,
  occurrence,
}: {
  event: string;
  occurrence?: string | null;
}) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const query = useQuery(eventImpactQueries.decisions(event, true));
  const [selected, select] = useState<TeachingImpactDecision | null>(null);
  const [offset, setOffset] = useState(0);
  const rows = (query.data ?? []).filter(
    (row) => row.event_id === event && (row.occurrence_id ?? null) === (occurrence ?? null),
  );
  const start = clampPageOffset(offset, rows.length, impactLimits.history);
  return (
    <Panel stack>
      <PanelHeader
        title={t("eventImpact.history")}
        description={
          rows.some((row) => row.status === "applied") ? t("eventImpact.historyHint") : undefined
        }
      />
      {query.isPending ? (
        <LoadingState layout="list" />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("eventImpact.noDecisions")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(0, start + impactLimits.history).map((row) => {
            const needsExtra = row.changes.some((change) => change.kind === "extra_lesson");
            return (
              <RecordRow
                key={row.id}
                title={<DateText value={row.created_at} includeTime />}
                actions={
                  row.status === "applied" && (
                    <Button
                      variant="secondary"
                      disabled={needsExtra && !can("timetable.extra.review")}
                      onClick={() => select(row)}
                    >
                      {t("eventImpact.revert")}
                    </Button>
                  )
                }
              >
                <p>
                  {t(row.status === "applied" ? "eventImpact.applied" : "eventImpact.reverted")}
                </p>
                <p>{row.reason}</p>
                <p>{t("eventImpact.changeCount", { count: row.changes.length })}</p>
                {row.reverted_at && <DateText value={row.reverted_at} includeTime />}
                {needsExtra && !can("timetable.extra.review") && (
                  <p>{t("eventImpact.extraPermission")}</p>
                )}
              </RecordRow>
            );
          })}
        </ul>
      )}
      <MoreRows
        offset={start}
        pageSize={impactLimits.history}
        total={rows.length}
        onChange={setOffset}
      />
      {selected && (
        <RevertImpactForm event={event} decision={selected} onClose={() => select(null)} />
      )}
    </Panel>
  );
}
