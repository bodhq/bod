import type { ReadGrantCreate, ReadGrantRead } from "@bod/api-client";

import {
  createGrantApiV1TimetableReadGrantsPost,
  listGrantsApiV1TimetableReadGrantsGet,
  revokeGrantApiV1TimetableReadGrantsGrantIdRevokePost,
} from "@bod/api-client/sdk.gen";
import {
  type ApiError,
  apiClient,
  apiData,
  i18n,
  localizedApiError,
  PAGE_SIZE,
  useDomainCommand,
  usePagedRows,
} from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";

const grantsKey = ["timetable", "read-grants"] as const;

export function useReadGrants() {
  return usePagedRows((offset) => ({
    queryKey: [...grantsKey, offset],
    gcTime: 0,
    queryFn: async ({ signal }) =>
      apiData(
        await listGrantsApiV1TimetableReadGrantsGet({
          client: apiClient,
          signal,
          query: { offset, limit: PAGE_SIZE },
        }),
      ),
  }));
}

export function useReadGrantActions() {
  const command = useDomainCommand("timetable");
  const cache = useQueryClient();
  return {
    ...command,
    create: async (body: Omit<ReadGrantCreate, "command_id">) => {
      try {
        return await command.mutateAsync({
          key: grantsKey,
          body,
          execute: async (command_id) =>
            apiData(
              await createGrantApiV1TimetableReadGrantsPost({
                client: apiClient,
                body: { ...body, command_id },
              }),
            ),
        });
      } catch (error) {
        const failure = error as ApiError;
        switch (failure.reason) {
          case "timetable_read_grant_inactive_user":
            throw localizedApiError(failure, i18n.t("timetable:access.inactive"));
          case "timetable_read_grant_dates_invalid":
            throw localizedApiError(failure, i18n.t("timetable:access.invalidDates"));
          case "timetable_read_grant_interval_invalid":
            throw localizedApiError(failure, i18n.t("timetable:access.invalidInterval"));
          default:
            throw error;
        }
      }
    },
    revoke: async (grant: ReadGrantRead) => {
      const body = { expected_revision: grant.revision };
      try {
        return await command.mutateAsync({
          key: [...grantsKey, grant.id, "revoke"],
          body,
          execute: async (command_id) =>
            apiData(
              await revokeGrantApiV1TimetableReadGrantsGrantIdRevokePost({
                client: apiClient,
                path: { grant_id: grant.id },
                body: { ...body, command_id },
              }),
            ),
        });
      } catch (error) {
        const failure = error as ApiError;
        if (
          failure.reason === "stale_revision" ||
          failure.reason === "timetable_read_grant_revoked"
        ) {
          void cache.invalidateQueries({ queryKey: grantsKey });
          throw localizedApiError(failure, i18n.t("timetable:access.changed"));
        }
        throw error;
      }
    },
  };
}
