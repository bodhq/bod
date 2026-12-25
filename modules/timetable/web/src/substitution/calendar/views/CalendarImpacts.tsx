import type { EventRead } from "@bod/api-client";

import {
  addDays,
  clampPageOffset,
  DateRangePicker,
  DateText,
  EmptyState,
  ErrorState,
  isSchoolDate,
  LoadingState,
  MoreRows,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  today,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { eventImpactQueries, impactLimits } from "../api";
import { EventTeachingImpact } from "../components/EventTeachingImpact";

export function CalendarImpacts({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const user = useAuthUser();
  const allowed = can("calendar.manage") || can("calendar.write");
  const [period, setPeriod] = useState(() => ({ from: today(), to: addDays(today(), 30) }));
  const valid =
    isSchoolDate(period.from) &&
    isSchoolDate(period.to) &&
    period.to >= period.from &&
    period.to <= addDays(period.from, 92);
  const query = useQuery(eventImpactQueries.events(period.from, period.to, allowed && valid));
  const [event, select] = useState<EventRead | null>(null);
  const [offset, setOffset] = useState(0);
  if (!allowed)
    return (
      <Panel>
        <EmptyState title={t("eventImpact.access")} />
      </Panel>
    );
  if (event)
    return (
      <EventTeachingImpact
        key={event.occurrence_id ?? event.id}
        event={event}
        onClose={() => select(null)}
        onDirtyChange={onDirtyChange}
      />
    );
  const rows = (query.data ?? []).filter(
    (row) => can("calendar.manage") || row.organizer_id === user?.id,
  );
  const start = clampPageOffset(offset, rows.length, impactLimits.events);
  return (
    <Panel className="ui-stack">
      <PanelHeader
        variant="page"
        title={t("eventImpact.title")}
        description={t("eventImpact.hint")}
      />
      <DateRangePicker
        label={t("eventImpact.period")}
        value={period}
        onChange={(value) => {
          setPeriod(value);
          setOffset(0);
        }}
        error={valid ? undefined : t("eventImpact.invalidPeriod")}
      />
      {!valid ? null : query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("eventImpact.noEvents")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(0, start + impactLimits.events).map((row) => (
            <RecordRow
              key={row.occurrence_id ?? row.id}
              title={row.title}
              actions={
                <NavigationButton
                  size="default"
                  disabled={Date.parse(row.ends_at) - Date.parse(row.starts_at) > 31 * 86400000}
                  onClick={() => select(row)}
                >
                  {t("eventImpact.open")}
                </NavigationButton>
              }
            >
              <p>
                <DateText value={row.starts_at} includeTime />
                {" – "}
                <DateText value={row.ends_at} includeTime />
              </p>
              {Date.parse(row.ends_at) - Date.parse(row.starts_at) > 31 * 86400000 && (
                <p>{t("eventImpact.intervalLimit")}</p>
              )}
              {row.status !== "active" && (
                <p>{t(row.status === "draft" ? "eventImpact.draft" : "eventImpact.cancelled")}</p>
              )}
            </RecordRow>
          ))}
        </ul>
      )}
      <MoreRows
        offset={start}
        pageSize={impactLimits.events}
        total={rows.length}
        onChange={setOffset}
      />
    </Panel>
  );
}
