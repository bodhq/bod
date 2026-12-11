import type {
  RoomAvailabilityApiV1RoomsAvailabilityGetData,
  RoomImpactPreview,
  RoomImpactRequest,
} from "@bod/api-client";

import { roomAvailabilityApiV1RoomsAvailabilityGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, request, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
export type RoomSearch = RoomAvailabilityApiV1RoomsAvailabilityGetData["query"];
export const useRoomAvailability = (query: RoomSearch | null, offset: number) =>
  useQuery({
    queryKey: [...workspaceKey, "room-availability", query, offset],
    enabled: !!query,
    queryFn: async ({ signal }) =>
      apiData(
        await roomAvailabilityApiV1RoomsAvailabilityGet({
          client: apiClient,
          signal,
          query: { ...(query as RoomSearch), offset, limit: 20 },
        }),
      ),
  });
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
