import type { TeachingImpactDecision } from "@bod/api-client";

import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { eventImpactQueries } from "../api";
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
  if (selected)
    return <RevertImpactForm event={event} decision={selected} onClose={() => select(null)} />;
  const rows = (query.data ?? []).filter(
    (row) => (row.occurrence_id ?? null) === (occurrence ?? null),
  );
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 30) * 30));
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("eventImpact.history")} description={t("eventImpact.historyHint")} />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("eventImpact.noDecisions")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(start, start + 30).map((row) => {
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
      <Pagination
        offset={start}
        pageSize={30}
        count={rows.slice(start, start + 30).length}
        total={rows.length}
        onChange={setOffset}
      />
    </Panel>
  );
}
