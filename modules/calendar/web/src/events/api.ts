import type {
  AudiencePreview,
  AudiencePreviewRequest,
  OccurrenceRead,
  RegistrationOverview,
  RegistrationParticipant,
  SeriesRead,
  SettingsRead,
} from "@bod/api-client";

import { request, requireValue, schoolInstant, useCollectionSeries } from "@bod/core";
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

export const audienceQuery = (event: string, body: AudiencePreviewRequest | null) =>
  queryOptions({
    queryKey: ["calendar", "event-audience", event, body],
    enabled: !!event && !!body,
    staleTime: 0,
    queryFn: ({ signal }) =>
      request<AudiencePreview>("POST", `/api/v1/school-calendar/events/${event}/audience-preview`, {
        signal,
        body: requireValue(body),
      }),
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
