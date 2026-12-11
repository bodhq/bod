import type {
  NotificationPage,
  PreferenceWrite,
  PushDeviceRead,
  WorkOverview,
} from "@bod/api-client";

import { apiClient } from "../api/client";
import { collectPages } from "../api/pagination";
import { apiData } from "../api/result";
import { request } from "../records/api";

const path = "/api/v1/notifications";
export const notificationsApi = {
  inbox: (before: number | undefined, unread: boolean, signal?: AbortSignal) =>
    request<NotificationPage>("GET", path, {
      signal,
      query: {
        limit: 50,
        unread_only: String(unread),
        ...(before ? { before_sequence: before } : {}),
      },
    }),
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
