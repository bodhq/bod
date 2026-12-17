import type {
  AvailabilityRead,
  AvailableResource,
  ReservationImpact,
  ReservationOccupancyRead,
  ResourceRead,
  SeriesPreview,
  SeriesPreviewInput,
} from "@bod/api-client";

import { collectPages, request, requireValue } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export interface BookingWindow {
  starts_at: string;
  ends_at: string;
}

export const bookingQueries = {
  eventImpact: (id: string, interval: BookingWindow) =>
    queryOptions({
      queryKey: ["reservations", "occurrence-impact", id, interval],
      gcTime: 0,
      retry: false,
      queryFn: ({ signal }) =>
        request<ReservationImpact[]>("GET", `/api/v1/reservations/event-occurrences/${id}/impact`, {
          signal,
          query: { ...interval },
        }),
    }),
  resources: () =>
    queryOptions({
      queryKey: ["reservations", "all-resources"],
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<ResourceRead[]>("GET", "/api/v1/reservations/resources", {
              signal,
              query: { offset, limit },
            }),
          signal,
        ),
    }),
  available: (window: BookingWindow | null, quantity: number, enabled: boolean) =>
    queryOptions({
      queryKey: ["reservations", "available-resources", window, quantity],
      enabled: enabled && !!window,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<AvailableResource[]>("GET", "/api/v1/reservations/resources/available", {
              signal,
              query: { ...requireValue(window), quantity, offset, limit },
            }),
          signal,
        ),
    }),
  availability: (
    resource: string,
    window: BookingWindow | null,
    quantity: number,
    reservation: string,
  ) =>
    queryOptions({
      queryKey: ["reservations", "availability", resource, window, quantity, reservation],
      enabled:
        !!resource && !!window && Number.isInteger(quantity) && quantity > 0 && quantity <= 10000,
      staleTime: 0,
      queryFn: ({ signal }) =>
        request<AvailabilityRead>(
          "GET",
          `/api/v1/reservations/resources/${resource}/availability`,
          {
            signal,
            query: {
              ...requireValue(window),
              quantity,
              ...(reservation ? { reservation_id: reservation } : {}),
            },
          },
        ),
    }),
  occupancy: (resource: string, window: BookingWindow | null) =>
    queryOptions({
      queryKey: ["reservations", "occupancy", resource, window],
      enabled: !!resource && !!window,
      queryFn: ({ signal }) =>
        request<ReservationOccupancyRead>(
          "GET",
          `/api/v1/reservations/resources/${resource}/occupancy`,
          { signal, query: { ...requireValue(window) } },
        ),
    }),
  series: (body: SeriesPreviewInput | null) =>
    queryOptions({
      queryKey: ["reservations", "series-preview", body],
      enabled: !!body,
      staleTime: 0,
      queryFn: ({ signal }) =>
        request<SeriesPreview>("POST", "/api/v1/reservations/series-preview", {
          signal,
          body: requireValue(body),
        }),
    }),
};
