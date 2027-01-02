import type { ReservationImpact, SeriesPreview, SeriesPreviewInput } from "@bod/api-client";

import {
  availableResourcesApiV1ReservationsResourcesAvailableGet,
  resourceAvailabilityApiV1ReservationsResourcesResourceIdAvailabilityGet,
  resourceOccupancyApiV1ReservationsResourcesResourceIdOccupancyGet,
  resourcesApiV1ReservationsResourcesGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages, i18n, request, requireValue } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

import { matchesSeries, quantityRule } from "./model";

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
          async (offset, limit) =>
            apiData(
              await resourcesApiV1ReservationsResourcesGet({
                client: apiClient,
                signal,
                query: { offset, limit },
              }),
            ),
          signal,
        ),
    }),
  available: (window: BookingWindow | null, quantity: number, enabled: boolean) =>
    queryOptions({
      queryKey: ["reservations", "available-resources", window, quantity],
      enabled: enabled && !!window,
      staleTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await availableResourcesApiV1ReservationsResourcesAvailableGet({
                client: apiClient,
                signal,
                query: { ...requireValue(window), quantity, offset, limit },
              }),
            ),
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
      enabled: !!resource && !!window && quantityRule.safeParse(quantity).success,
      staleTime: 0,
      queryFn: async ({ signal }) => {
        const interval = requireValue(window);
        const result = apiData(
          await resourceAvailabilityApiV1ReservationsResourcesResourceIdAvailabilityGet({
            client: apiClient,
            path: { resource_id: resource },
            signal,
            query: {
              ...interval,
              quantity,
              ...(reservation ? { reservation_id: reservation } : {}),
            },
          }),
        );
        if (
          result.resource_id !== resource ||
          result.requested_quantity !== quantity ||
          Date.parse(result.starts_at) !== Date.parse(interval.starts_at) ||
          Date.parse(result.ends_at) !== Date.parse(interval.ends_at) ||
          (result.available && !(result.available_quantity >= quantity))
        )
          throw new Error(i18n.t("reservations:booking.recheck"));
        return result;
      },
    }),
  occupancy: (resource: string, window: BookingWindow | null) =>
    queryOptions({
      queryKey: ["reservations", "occupancy", resource, window],
      enabled: !!resource && !!window,
      staleTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await resourceOccupancyApiV1ReservationsResourcesResourceIdOccupancyGet({
            client: apiClient,
            path: { resource_id: resource },
            signal,
            query: { ...requireValue(window) },
          }),
        ),
    }),
  series: (body: SeriesPreviewInput | null) =>
    queryOptions({
      queryKey: ["reservations", "series-preview", body],
      enabled: !!body,
      staleTime: 0,
      queryFn: async ({ signal }) => {
        const input = requireValue(body);
        const preview = await request<SeriesPreview>(
          "POST",
          "/api/v1/reservations/series-preview",
          {
            signal,
            body: input,
          },
        );
        if (!matchesSeries(input, preview)) throw new Error(i18n.t("reservations:booking.recheck"));
        return preview;
      },
    }),
};
