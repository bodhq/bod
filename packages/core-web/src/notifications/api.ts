import type {
  PreferenceWrite,
  PushConfiguration,
  PushDeliveryRead,
  PushDeviceCreate,
  PushDeviceRead,
  WorkOverview,
} from "@bod/api-client";

import { inboxApiV1NotificationsGet } from "@bod/api-client/sdk.gen";
import {
  zListPushDevicesApiV1NotificationsPushDevicesGetQuery,
  zPushDeliveriesApiV1NotificationsPushDevicesDeviceIdDeliveriesGetQuery,
} from "@bod/api-client/zod.gen";

import { apiClient } from "../api/client";
import { collectPages } from "../api/pagination";
import { apiData } from "../api/result";
import { request } from "../records/api";

// Keep the inline history compact even when the API permits larger pages.
const deliveryLimit =
  zPushDeliveriesApiV1NotificationsPushDevicesDeviceIdDeliveriesGetQuery.shape.limit;
export const deliveryPageSize = deliveryLimit.safeParse(10).data ?? deliveryLimit.parse(undefined);
const devicePageSize =
  zListPushDevicesApiV1NotificationsPushDevicesGetQuery.shape.limit.parse(undefined);

const path = "/api/v1/notifications";
export const notificationsApi = {
  pushConfig: (signal: AbortSignal) =>
    request<PushConfiguration>("GET", `${path}/push-config`, { signal }),
  deliveries: (id: string, offset: number, signal: AbortSignal) =>
    request<PushDeliveryRead[]>("GET", `${path}/push-devices/${id}/deliveries`, {
      signal,
      query: { offset, limit: deliveryPageSize },
    }),
  register: (body: PushDeviceCreate) =>
    request<PushDeviceRead>("POST", `${path}/push-devices`, { body }),
  inbox: async (before: number | undefined, unread: boolean, signal?: AbortSignal) =>
    apiData(
      await inboxApiV1NotificationsGet({
        client: apiClient,
        signal,
        query: { unread_only: unread, before_sequence: before },
      }),
    ),
  preferences: (signal?: AbortSignal) =>
    request<PreferenceWrite[]>("GET", `${path}/preferences`, { signal }),
  preference: (body: PreferenceWrite) =>
    request<PreferenceWrite>("PUT", `${path}/preferences`, { body }),
  work: (signal?: AbortSignal) => request<WorkOverview>("GET", `${path}/work`, { signal }),
  devices: (signal?: AbortSignal) =>
    collectPages(
      (offset, limit) =>
        request<PushDeviceRead[]>("GET", `${path}/push-devices`, {
          signal,
          query: { offset, limit },
        }),
      signal,
      { pageSize: devicePageSize },
    ),
  revokeDevice: async (id: string, commandId: string) =>
    apiData(
      await apiClient.post<Record<200, PushDeviceRead>>({
        url: `${path}/push-devices/${id}/revoke`,
        body: { command_id: commandId },
        headers: { "Content-Type": "application/json" },
      }),
    ),
};
