import type {
  AudiencePreviewRequest,
  EventRead,
  OccurrenceRead,
  RegistrationOverview,
  RegistrationParticipant,
  SeriesRead,
  SettingsRead,
} from "@bod/api-client";

import {
  audiencePreviewApiV1SchoolCalendarEventsEventIdAudiencePreviewPost,
  eventsApiV1SchoolCalendarEventsGet,
} from "@bod/api-client/sdk.gen";
import {
  addDays,
  apiClient,
  apiData,
  collectPages,
  request,
  requireValue,
  schoolInstant,
  useCollectionSeries,
} from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export function eventInterval(from: string, to: string) {
  if (!from || !to) return null;
  try {
    const starts_at = schoolInstant(from),
      ends_at = schoolInstant(to);
    return Date.parse(starts_at) < Date.parse(ends_at) ? { starts_at, ends_at } : null;
  } catch {
    return null;
  }
}

export function currentEventQuery(original: EventRead, day: string) {
  return queryOptions({
    queryKey: ["calendar", "compare-event", original.id, day],
    enabled: !!day,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const date_from = schoolInstant(`${day}T00:00`),
        date_to = schoolInstant(`${addDays(day, 1)}T00:00`);
      const rows = await collectPages(
        async (offset, limit) =>
          apiData(
            await eventsApiV1SchoolCalendarEventsGet({
              client: apiClient,
              signal,
              query: { date_from, date_to, offset, limit },
            }),
          ),
        signal,
      );
      return rows.find((row) => row.id === original.id && !row.occurrence_id) ?? null;
    },
  });
}

export const audienceQuery = (event: string, body: AudiencePreviewRequest | null, review = 0) =>
  queryOptions({
    queryKey: ["calendar", "event-audience", event, body, review],
    enabled: !!event && !!body,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) =>
      apiData(
        await audiencePreviewApiV1SchoolCalendarEventsEventIdAudiencePreviewPost({
          client: apiClient,
          path: { event_id: event },
          signal,
          body: requireValue(body),
        }),
      ),
  });

export const useEventOccurrences = (event: string) =>
  useCollectionSeries<OccurrenceRead>(
    "calendar",
    `/api/v1/school-calendar/events/${event}/occurrences`,
  );

export const useEventSeries = (event: string) =>
  useCollectionSeries<SeriesRead>("calendar", `/api/v1/school-calendar/events/${event}/series`);

export const seriesQuery = (event: string, series: string) =>
  queryOptions({
    queryKey: ["calendar", "event-series", event, series],
    queryFn: ({ signal }) =>
      request<SeriesRead>("GET", `/api/v1/school-calendar/events/${event}/series/${series}`, {
        signal,
      }),
  });

async function optionalRead<T>(url: string, signal: AbortSignal): Promise<T | null> {
  try {
    return await request<T>("GET", url, { signal });
  } catch (error) {
    if ((error as { status?: number }).status === 404) return null;
    throw error;
  }
}

export const registrationQueries = {
  settings: (event: string) =>
    queryOptions({
      queryKey: ["calendar", "registration-settings", event],
      gcTime: 0,
      queryFn: ({ signal }) =>
        optionalRead<SettingsRead>(
          `/api/v1/school-calendar/events/${event}/registration-settings`,
          signal,
        ),
    }),
  own: (event: string) =>
    queryOptions({
      queryKey: ["calendar", "registration", event],
      gcTime: 0,
      queryFn: ({ signal }) =>
        optionalRead<RegistrationOverview>(
          `/api/v1/school-calendar/events/${event}/registration`,
          signal,
        ),
    }),
};

export const useRegistrationParticipants = (event: string, enabled: boolean) =>
  useCollectionSeries<RegistrationParticipant>(
    "calendar",
    `/api/v1/school-calendar/events/${event}/registration-participants`,
    {},
    enabled,
  );
