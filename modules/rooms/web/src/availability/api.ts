import type {
  RoomAvailabilityApiV1RoomsAvailabilityGetData,
  RoomImpactPreview,
  RoomImpactRequest,
} from "@bod/api-client";

import { roomAvailabilityApiV1RoomsAvailabilityGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages, request, usePagedRows, workspaceKey } from "@bod/core";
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
        return allPages ? collectPages(load, signal, { pageSize: 100 }) : load(offset, 20);
      },
    }),
    allPages ? Infinity : 20,
  );
export const useRoomImpact = (roomId: string, body: RoomImpactRequest | null) =>
  useQuery({
    queryKey: [...workspaceKey, "room-impact", roomId, body],
    enabled: !!body,
    queryFn: ({ signal }) =>
      request<RoomImpactPreview>("POST", `/api/v1/rooms/${roomId}/impact-preview`, {
        signal,
        body: body as RoomImpactRequest,
      }),
  });
