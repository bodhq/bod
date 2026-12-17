import type {
  ConfirmSeries,
  ConfirmSeriesChange,
  ReservationRead,
  ReservationSeriesRead,
  Reserve,
  ResourceCreate,
  RevisionCommand,
  SeriesChangeInput,
  UpdateReservation,
  UpdateResource,
} from "@bod/api-client";

import {
  previewChangeApiV1ReservationsSeriesSeriesIdChangePreviewPost,
  readSeriesApiV1ReservationsSeriesSeriesIdGet,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  collectPages,
  request,
  useAuthStore,
  useDomainCommand,
  usePagedCollection,
  useTranslation,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef } from "react";
export function useMonthReservations(date_from: string, date_to: string, enabled: boolean) {
  return useQuery({
    queryKey: ["reservations", "month", date_from, date_to],
    enabled,
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<ReservationRead[]>("GET", "/api/v1/reservations", {
            signal,
            query: { date_from, date_to, offset, limit },
          }),
        signal,
      ),
  });
}
export const useReservations = (enabled = true) =>
  usePagedCollection<ReservationRead>("reservations", "/api/v1/reservations", {}, enabled);
export const useReservationSeries = (enabled: boolean) =>
  usePagedCollection<ReservationSeriesRead>(
    "reservations",
    "/api/v1/reservations/series",
    {},
    enabled,
  );
export function useSeriesDetail(id: string) {
  return useQuery({
    queryKey: ["reservations", "series", id],
    enabled: !!id,
    queryFn: async ({ signal }) =>
      apiData(
        await readSeriesApiV1ReservationsSeriesSeriesIdGet({
          client: apiClient,
          signal,
          path: { series_id: id },
        }),
      ),
  });
}
export function useSeriesPreview(id: string) {
  return useMutation({
    mutationFn: async (body: SeriesChangeInput) =>
      apiData(
        await previewChangeApiV1ReservationsSeriesSeriesIdChangePreviewPost({
          client: apiClient,
          body,
          path: { series_id: id },
        }),
      ),
  });
}
export function useReservationActions() {
  const command = useDomainCommand("reservations");
  const version = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation();
  const send = async (
    path: string,
    body: Record<string, unknown>,
    method: "POST" | "PATCH" = "POST",
  ) => {
    const check = () => {
      if (version !== useAuthStore.getState().sessionVersion)
        throw Object.assign(new Error(t("command.sessionChanged")), { status: 409 });
    };
    check();
    const result = await command.mutateAsync({ path, body, method });
    check();
    return result;
  };
  return {
    ...command,
    reserve: (body: Omit<Reserve, "command_id">) => send("/api/v1/reservations", body),
    reserveSeries: (body: Omit<ConfirmSeries, "command_id">) =>
      send("/api/v1/reservations/series", body),
    changeSeries: (id: string, body: Omit<ConfirmSeriesChange, "command_id">) =>
      send(`/api/v1/reservations/series/${id}/change`, body),
    createResource: (body: Omit<ResourceCreate, "command_id">) =>
      send("/api/v1/reservations/resources", body),
    update: (id: string, body: Omit<UpdateReservation, "command_id">) =>
      send(`/api/v1/reservations/${id}`, body, "PATCH"),
    updateResource: (id: string, body: Omit<UpdateResource, "command_id">) =>
      send(`/api/v1/reservations/resources/${id}`, body, "PATCH"),
    cancel: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      send(`/api/v1/reservations/${id}/cancel`, body),
  };
}
