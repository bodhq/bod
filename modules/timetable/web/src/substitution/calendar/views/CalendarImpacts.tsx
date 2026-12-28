import type { EventRead } from "@bod/api-client";

import {
  addDays,
  Badge,
  clampPageOffset,
  DateRangePicker,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  IntervalText,
  isSchoolDate,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  RecordRow,
  searchText,
  today,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { eventImpactQueries, exceedsImpactWindow, impactLimits } from "../api";
import { EventTeachingImpact } from "../components/EventTeachingImpact";

const maxPeriodDays = 93;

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
    period.to <= addDays(period.from, maxPeriodDays - 1);
  const query = useQuery(eventImpactQueries.events(period.from, period.to, allowed && valid));
  const [event, select] = useState<EventRead | null>(null);
  const [search, setSearch] = useState("");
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
  const terms = searchText(search).split(/\s+/).filter(Boolean);
  const rows = (query.data ?? [])
    .filter((row) => can("calendar.manage") || row.organizer_id === user?.id)
    .filter((row) => {
      const text = searchText([row.title, row.location].filter(Boolean).join(" "));
      return terms.every((term) => text.includes(term));
    });
  const start = clampPageOffset(offset, rows.length, impactLimits.events);
  return (
    <Panel stack>
      <PanelHeader
        variant="page"
        title={t("eventImpact.title")}
        description={t("eventImpact.hint")}
      />
      <FormGrid layout="filters">
        <Input
          type="search"
          aria-label={t("eventImpact.search")}
          placeholder={t("eventImpact.search")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
        />
        <DateRangePicker
          aria-label={t("eventImpact.period")}
          maxDays={maxPeriodDays}
          value={period}
          onChange={(value) => {
            setPeriod(value);
            setOffset(0);
          }}
          error={valid ? undefined : t("eventImpact.invalidPeriod")}
        />
      </FormGrid>
      {!valid ? null : query.isPending ? (
        <LoadingState layout="list" />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t(terms.length ? "eventImpact.noMatches" : "eventImpact.noEvents")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(0, start + impactLimits.events).map((row) => {
            const tooLong = exceedsImpactWindow(row);
            return (
              <RecordRow
                key={row.occurrence_id ?? row.id}
                title={row.title}
                open={
                  tooLong ? undefined : { label: t("eventImpact.open"), onClick: () => select(row) }
                }
                metadata={
                  <>
                    <IntervalText
                      start={row.starts_at}
                      end={row.ends_at}
                      allDayLabel={row.all_day ? t("eventImpact.allDay") : undefined}
                    />
                    {row.location && <span>{row.location}</span>}
                  </>
                }
              >
                {tooLong && <p>{t("eventImpact.intervalLimit")}</p>}
                {row.status !== "active" && (
                  <Badge kind="status">
                    {t(row.status === "draft" ? "eventImpact.draft" : "eventImpact.cancelled")}
                  </Badge>
                )}
              </RecordRow>
            );
          })}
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
