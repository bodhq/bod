import type {
  RoomAvailabilityApiV1RoomsAvailabilityGetData,
  RoomImpactRequest,
} from "@bod/api-client";

import {
  roomAvailabilityApiV1RoomsAvailabilityGet,
  roomImpactPreviewApiV1RoomsRoomIdImpactPreviewPost,
} from "@bod/api-client/sdk.gen";
import { zRoomAvailabilityApiV1RoomsAvailabilityGetQuery as roomAvailabilityQuery } from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  collectPages,
  maxPageSize,
  usePagedRows,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
export type RoomSearch = RoomAvailabilityApiV1RoomsAvailabilityGetData["query"];

export const useRoomAvailability = (query: RoomSearch | null, allPages = false) =>
  usePagedRows(
    (offset) => ({
      queryKey: [...workspaceKey, "room-availability", query, allPages ? "all" : offset],
      enabled: !!query,
      queryFn: async ({ signal }) => {
        if (!query) return [];
        const load = async (start: number, limit: number) =>
          apiData(
            await roomAvailabilityApiV1RoomsAvailabilityGet({
              client: apiClient,
              signal,
              query: { ...query, offset: start, limit },
            }),
          );
        return allPages
          ? collectPages(load, signal, { pageSize: maxPageSize(roomAvailabilityQuery) })
          : load(offset, 20);
      },
    }),
    allPages ? Infinity : 20,
  );

export const useRoomImpact = (roomId: string, body: RoomImpactRequest | null) =>
  useQuery({
    queryKey: [...workspaceKey, "room-impact", roomId, body],
    enabled: !!body,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    queryFn: async ({ signal }) => {
      if (!body) return null;
      return apiData(
        await roomImpactPreviewApiV1RoomsRoomIdImpactPreviewPost({
          client: apiClient,
          path: { room_id: roomId },
          signal,
          body,
        }),
      );
    },
  });
