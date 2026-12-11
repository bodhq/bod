import type { EventRead } from "@bod/api-client";

import {
  AsyncList,
  AttachmentButton,
  addDays,
  Button,
  DateRangePicker,
  DateText,
  EmptyState,
  ModuleLayout,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  schoolDay,
  schoolInstant,
  TextContent,
  timeLabel,
  today,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useEvents } from "../api";
import "../styles.css";
import { EventForm } from "./EventForm";
export function AgendaView() {
  const { t } = useTranslation("calendar");
  const can = usePermissions();
  const user = useAuthUser();
  const [range, setRange] = useState({ from: today(), to: addDays(today(), 30) });
  const list = useEvents(
    schoolInstant(`${range.from}T00:00`),
    schoolInstant(`${addDays(range.to, 1)}T00:00`),
  );
  const [form, setForm] = useState<EventRead | "new" | null>(null);
  if (form)
    return (
      <ModuleLayout title={t("pageTitle")}>
        <EventForm event={form === "new" ? undefined : form} onClose={() => setForm(null)} />
      </ModuleLayout>
    );
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel>
        <PanelHeader
          title={t("agenda")}
          description={t("eventHint")}
          actions={
            can("calendar.write") && <Button onClick={() => setForm("new")}>{t("newEvent")}</Button>
          }
        />
        <DateRangePicker
          label={t("range")}
          value={range}
          onChange={(value) => {
            setRange(value);
            list.setOffset(0);
          }}
          max={addDays(range.from, 364)}
        />
        <AsyncList
          state={queryContent(list)}
          onRetry={() => list.refetch()}
          label={t("agenda")}
          empty={<EmptyState title={t("empty")} />}
          getKey={(event) => event.id}
          className="calendar-agenda"
        >
          {(item) =>
            item.status === "loading" ? (
              <RecordRow pending />
            ) : (
              <li className="calendar-event">
                <div className="calendar-date">
                  <DateText value={schoolDay(item.data.starts_at)} />
                </div>
                <article>
                  <PanelHeader
                    level="h3"
                    title={item.data.title}
                    actions={
                      can("calendar.write") &&
                      (item.data.organizer_id === user?.id || can("calendar.manage")) && (
                        <Button variant="secondary" onClick={() => setForm(item.data)}>
                          {t("edit")}
                        </Button>
                      )
                    }
                  />
                  <p>
                    {item.data.all_day
                      ? t("allDay")
                      : `${timeLabel(item.data.starts_at)} – ${timeLabel(item.data.ends_at)}`}
                  </p>
                  {schoolDay(item.data.starts_at) !==
                    (item.data.all_day
                      ? addDays(schoolDay(item.data.ends_at), -1)
                      : schoolDay(item.data.ends_at)) && (
                    <p>
                      <DateText
                        value={
                          item.data.all_day
                            ? addDays(schoolDay(item.data.ends_at), -1)
                            : schoolDay(item.data.ends_at)
                        }
                      />
                    </p>
                  )}
                  {item.data.location && <p>{item.data.location}</p>}
                  {item.data.description && <TextContent>{item.data.description}</TextContent>}
                  {item.data.status === "cancelled" && <p>{t("cancelled")}</p>}
                  <AttachmentButton
                    sourceType="school_events"
                    sourceId={item.data.id}
                    sourceLabel={item.data.title}
                    editable={
                      can("calendar.write") &&
                      (item.data.organizer_id === user?.id || can("calendar.manage"))
                    }
                  />
                </article>
              </li>
            )
          }
        </AsyncList>
        <Pagination
          offset={list.offset}
          count={list.data?.length ?? 0}
          pending={list.isFetching}
          onChange={list.setOffset}
        />
      </Panel>
    </ModuleLayout>
  );
}
