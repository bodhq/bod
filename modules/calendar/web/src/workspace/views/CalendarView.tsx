import type { EventRead } from "@bod/api-client";

import {
  AgendaMonth,
  AsyncList,
  addDays,
  Button,
  ChoiceGroup,
  DateRangePicker,
  daysInPeriod,
  EmptyState,
  isSchoolDate,
  ModuleLayout,
  monthRange,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  RecordRow,
  schoolInstant,
  usePageCommands,
  usePermissions,
  useQueryValue,
  useSchoolDay,
  useTranslation,
} from "@bod/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { EventDetails } from "../../events/components/EventDetails";
import { EventForm } from "../../events/components/EventForm";
import { EventTime } from "../../events/components/EventTime";
import { useEvents, useMonthEvents } from "../../events/hooks/useEvents";
export function CalendarView() {
  const { t } = useTranslation("calendar");
  const can = usePermissions();
  const [from, selectFrom] = useQueryValue("from");
  const [to] = useQueryValue("to");
  const { day } = useSchoolDay();
  const [requested, chooseDay] = useQueryValue("eventDay");
  const [month, selectMonth] = useQueryValue("month");
  const monthly = !(
    isSchoolDate(from) &&
    isSchoolDate(to) &&
    to >= from &&
    to <= addDays(from, 364)
  );
  const calendar = monthRange(
    isSchoolDate(month) ? month : isSchoolDate(requested) ? requested : day,
  );
  const selected =
    monthly && isSchoolDate(requested) && requested >= calendar.from && requested <= calendar.to
      ? requested
      : "";
  const monthList = useMonthEvents(
    schoolInstant(`${calendar.from}T00:00`),
    schoolInstant(`${addDays(calendar.to, 1)}T00:00`),
    monthly,
  );
  const dates = (item: EventRead) => daysInPeriod(item.starts_at, item.ends_at, calendar);
  const showMonth = (date: string, focus = "") =>
    selectMonth(monthRange(date || day).from, { from: "", to: "", eventDay: focus });
  const presets = [
    { value: "1", label: t("currentDay") },
    { value: "7", label: t("nextWeek") },
    { value: "30", label: t("nextMonth") },
  ];
  const range =
    isSchoolDate(from) && isSchoolDate(to) && to >= from && to <= addDays(from, 364)
      ? { from, to }
      : { from: day, to: addDays(day, 29) };
  const active = presets.find(
    (item) => range.from === day && range.to === addDays(day, Number(item.value) - 1),
  );
  const list = useEvents(
    schoolInstant(`${range.from}T00:00`),
    schoolInstant(`${addDays(range.to, 1)}T00:00`),
    !monthly,
  );
  const setRange = (value: typeof range) => {
    list.setOffset(0);
    selectFrom(value.from, { to: value.to, eventDay: "" });
  };
  const shift = (direction: 1 | -1) => {
    const length = (Date.parse(range.to) - Date.parse(range.from)) / 86400000 + 1;
    setRange({
      from: addDays(range.from, direction * length),
      to: addDays(range.to, direction * length),
    });
  };
  const [form, setForm] = useState<EventRead | "new" | null>(null);
  const [details, setDetails] = useState<EventRead | null>(null);
  const create = can("calendar.write") && !details && !form ? () => setForm("new") : undefined;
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
  if (form)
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
              <Button
                variant="secondary"
                onClick={() => (monthly ? showMonth(addDays(calendar.to, 1)) : shift(1))}
              >
                {t("nextPeriod")}
              </Button>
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
            open={{ label: t("events.details"), onClick: () => setDetails(item.data) }}
          >
            <EventTime event={item.data} />
            {item.data.location && <p>{item.data.location}</p>}
            {item.data.status !== "active" && <strong>{t(item.data.status)}</strong>}
          </RecordRow>
        )
      }
    </AsyncList>
  );
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel className="ui-stack calendar-program">
        <PanelHeader
          title={t("agenda")}
          actions={create && <Button onClick={create}>{t("newEvent")}</Button>}
        />
        <PanelToolbar>
          <ChoiceGroup
            variant="filter"
            stretch={false}
            label={t("range")}
            options={[
              { value: "month", label: t("month") },
              ...presets,
              { value: "range", label: t("custom") },
            ]}
            value={monthly ? "month" : (active?.value ?? "range")}
            onChange={(value) =>
              value === "month"
                ? showMonth(day)
                : setRange(
                    value === "range"
                      ? calendar
                      : { from: day, to: addDays(day, Number(value) - 1) },
                  )
            }
          />
          {!monthly && (
            <div className="calendar-range">
              <DateRangePicker
                label={t("range")}
                value={range}
                onChange={setRange}
                max={addDays(range.from, 364)}
              />
              <NavigationButton
                size="default"
                title={t("previousPeriod")}
                aria-label={t("previousPeriod")}
                onClick={() => shift(-1)}
              >
                <ChevronLeft size={18} />
                <span className="calendar-direction">{t("previous")}</span>
              </NavigationButton>
              <NavigationButton
                size="default"
                title={t("nextPeriod")}
                aria-label={t("nextPeriod")}
                onClick={() => shift(1)}
              >
                <span className="calendar-direction">{t("next")}</span>
                <ChevronRight size={18} />
              </NavigationButton>
            </div>
          )}
        </PanelToolbar>
        {monthly ? (
          <AgendaMonth
            month={calendar.from}
            day={selected}
            entries={entries.flatMap(dates)}
            onMonth={showMonth}
            onDay={(date) => (date ? showMonth(date, date) : chooseDay(""))}
          >
            {agenda}
          </AgendaMonth>
        ) : (
          <>
            {agenda}
            <Pagination
              offset={list.offset}
              count={list.data?.length ?? 0}
              pending={list.isFetching}
              onChange={list.setOffset}
            />
          </>
        )}
      </Panel>
    </ModuleLayout>
  );
}
