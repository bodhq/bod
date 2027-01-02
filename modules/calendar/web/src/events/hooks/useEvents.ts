import type {
  ChangeEvent,
  CreateEvent,
  EventRead,
  OccurrenceChange,
  OccurrenceCreate,
  PublishEvent,
  SeriesCancel,
  SeriesChange,
  SeriesCreate,
  SetRegistration,
} from "@bod/api-client";

import { changeApiV1SchoolCalendarEventsEventIdPatch } from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  collectPages,
  request,
  useCollectionSeries,
  useCommandSender,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export function useMonthEvents(date_from: string, date_to: string, enabled: boolean) {
  return useQuery({
    queryKey: ["calendar", "month", date_from, date_to],
    enabled,
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<EventRead[]>("GET", "/api/v1/school-calendar/events", {
            signal,
            query: { date_from, date_to, offset, limit },
          }),
        signal,
      ),
  });
}

export const useEvents = (date_from: string, date_to: string, enabled = true) =>
  useCollectionSeries<EventRead>(
    "calendar",
    "/api/v1/school-calendar/events",
    {
      date_from,
      date_to,
    },
    enabled,
  );

export function useEventActions() {
  const { command, send } = useCommandSender("calendar");
  return {
    ...command,
    create: (body: Omit<CreateEvent, "command_id">) => send("/api/v1/school-calendar/events", body),
    change: (id: string, body: Omit<ChangeEvent, "command_id">) =>
      command.mutateAsync({
        key: ["change-event", id],
        body,
        execute: async (command_id) =>
          apiData(
            await changeApiV1SchoolCalendarEventsEventIdPatch({
              client: apiClient,
              path: { event_id: id },
              body: { ...body, command_id },
            }),
          ),
      }),
    publish: (id: string, body: Omit<PublishEvent, "command_id">) =>
      send(`/api/v1/school-calendar/events/${id}/publish`, body),
    addOccurrence: (id: string, body: Omit<OccurrenceCreate, "command_id">) =>
      send(`/api/v1/school-calendar/events/${id}/occurrences`, body),
    changeOccurrence: (
      id: string,
      occurrence: string,
      body: Omit<OccurrenceChange, "command_id">,
    ) => send(`/api/v1/school-calendar/events/${id}/occurrences/${occurrence}`, body, "PATCH"),
    createSeries: (id: string, body: Omit<SeriesCreate, "command_id">) =>
      send(`/api/v1/school-calendar/events/${id}/series`, body),
    changeSeries: (id: string, series: string, body: Omit<SeriesChange, "command_id">) =>
      send(`/api/v1/school-calendar/events/${id}/series/${series}`, body, "PATCH"),
    cancelSeries: (id: string, series: string, body: Omit<SeriesCancel, "command_id">) =>
      send(`/api/v1/school-calendar/events/${id}/series/${series}/cancel`, body),
    setRegistration: (id: string, body: Omit<SetRegistration, "command_id">, existing: boolean) =>
      send(
        `/api/v1/school-calendar/events/${id}/registration-settings`,
        body,
        existing ? "PATCH" : "POST",
      ),
    join: (id: string) => send(`/api/v1/school-calendar/events/${id}/registration`, {}),
    leave: (id: string) => send(`/api/v1/school-calendar/events/${id}/registration/cancel`, {}),
    cancelParticipant: (id: string, student: string) =>
      send(`/api/v1/school-calendar/events/${id}/registration-participants/${student}/cancel`, {}),
  };
}
