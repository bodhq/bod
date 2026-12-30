import type { EventRead } from "@bod/api-client";

import {
  AsyncList,
  addDays,
  Badge,
  daysInPeriod,
  EmptyState,
  LoadMore,
  ModuleLayout,
  NavigationButton,
  queryContent,
  RecordRow,
  schoolInstant,
  usePageCommands,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { EventDetails } from "../../events/components/EventDetails";
import { EventForm } from "../../events/components/EventForm";
import { EventTime } from "../../events/components/EventTime";
import { useEventEditor } from "../../events/hooks/useEventEditor";
import { useEvents, useMonthEvents } from "../../events/hooks/useEvents";
import { CalendarProgram } from "../components/CalendarProgram";
import { useCalendarPeriod } from "../hooks/useCalendarPeriod";

export function CalendarView() {
  const { t } = useTranslation("calendar");

  const period = useCalendarPeriod();
  const { monthly, start, end, calendar, selected, range, showMonth, shift } = period;
  const monthList = useMonthEvents(start, end, monthly);
  const dates = (item: EventRead) => daysInPeriod(item.starts_at, item.ends_at, calendar);
  const list = useEvents(
    schoolInstant(`${range.from}T00:00`),
    schoolInstant(`${addDays(range.to, 1)}T00:00`),
    !monthly,
  );
  const [form, setForm] = useState<EventRead | "new" | null>(null);
  const [details, setDetails] = useState<EventRead | null>(null);
  const canWrite = useEventEditor();
  const create = canWrite && !details && !form ? () => setForm("new") : undefined;
  usePageCommands(create ? [{ id: "new-event", title: t("newEvent"), run: create }] : undefined);
  if (details)
    return (
      <ModuleLayout
        title={t("pageTitle")}
        contentKey={`${details.id}:${details.occurrence_id ?? "event"}`}
      >
        <EventDetails
          event={details}
          onClose={() => {
            setDetails(null);
            void (monthly ? monthList : list).refetch();
          }}
          onEdit={() => {
            setForm(details);
            setDetails(null);
          }}
        />
      </ModuleLayout>
    );
  if (form && canWrite)
    return (
      <ModuleLayout title={t("pageTitle")} contentKey={form === "new" ? "new" : `edit:${form.id}`}>
        <EventForm
          initialDay={monthly ? selected : range.from === range.to ? range.from : ""}
          event={form === "new" ? undefined : form}
          onClose={() => setForm(null)}
          onSaved={(date) => {
            setForm(null);
            if (monthly || date < range.from || date > range.to) showMonth(date, date);
          }}
        />
      </ModuleLayout>
    );
  const source = monthly ? monthList : list;
  const entries = source.data ?? [];
  const agenda = (
    <AsyncList
      state={queryContent(source, (rows) =>
        selected ? rows.filter((event) => dates(event).includes(selected)) : rows,
      )}
      onRetry={() => source.refetch()}
      label={t("agenda")}
      empty={
        <EmptyState
          title={t("noEvents")}
          action={
            !selected && (
              <NavigationButton
                size="default"
                onClick={() => (monthly ? showMonth(addDays(calendar.to, 1)) : shift(1))}
              >
                {t("nextPeriod")}
              </NavigationButton>
            )
          }
        />
      }
      getKey={(event) => event.occurrence_id ?? event.id}
      className="ui-plain-list"
    >
      {(item) =>
        item.status === "loading" ? (
          <RecordRow pending />
        ) : (
          <RecordRow
            title={item.data.title}
            badge={
              item.data.status !== "active" && <Badge kind="status">{t(item.data.status)}</Badge>
            }
            open={{ label: t("events.details"), onClick: () => setDetails(item.data) }}
          >
            <EventTime event={item.data} />
            {item.data.location && <p>{item.data.location}</p>}
          </RecordRow>
        )
      }
    </AsyncList>
  );
  return (
    <CalendarProgram
      period={period}
      entries={monthly ? entries.flatMap(dates) : []}
      create={create}
      continuation={!monthly && <LoadMore {...list.continuation} />}
    >
      {agenda}
    </CalendarProgram>
  );
}
