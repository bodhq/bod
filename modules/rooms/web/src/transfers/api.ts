import type { RoomDistanceModelsCreate } from "@bod/api-client/types.gen";
import type { ConnectionOperation } from "./connections";

import {
  createRoomConnectionsApiV1RoomsRoomConnectionsPost,
  createRoomDistanceModelsApiV1RoomsRoomDistanceModelsPost,
  deleteRoomConnectionsApiV1RoomsRoomConnectionsDistanceModelIdFromRoomIdToRoomIdDelete,
  getRoomDistanceModelsApiV1RoomsRoomDistanceModelsIdGet,
  listRoomConnectionsApiV1RoomsRoomConnectionsGet,
  listRoomDistanceModelsApiV1RoomsRoomDistanceModelsGet,
  patchRoomConnectionsApiV1RoomsRoomConnectionsDistanceModelIdFromRoomIdToRoomIdPatch,
  patchRoomDistanceModelsApiV1RoomsRoomDistanceModelsIdPatch,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, apiVoid, collectPages, PAGE_SIZE as limit } from "@bod/core";

export const getDistanceModels = (signal?: AbortSignal) =>
  collectPages(
    async (offset) =>
      apiData(
        await listRoomDistanceModelsApiV1RoomsRoomDistanceModelsGet({
          client: apiClient,
          signal,
          query: { offset, limit },
        }),
      ),
    signal,
  );

export const getConnections = (signal?: AbortSignal) =>
  collectPages(
    async (offset) =>
      apiData(
        await listRoomConnectionsApiV1RoomsRoomConnectionsGet({
          client: apiClient,
          signal,
          query: { offset, limit },
        }),
      ),
    signal,
  );

export async function getDistanceModel(id: string) {
  return apiData(
    await getRoomDistanceModelsApiV1RoomsRoomDistanceModelsIdGet({
      client: apiClient,
      path: { id },
    }),
  );
}

export async function saveDistanceModel(id: string | undefined, body: RoomDistanceModelsCreate) {
  return id
    ? apiData(
        await patchRoomDistanceModelsApiV1RoomsRoomDistanceModelsIdPatch({
          client: apiClient,
          path: { id },
          body,
        }),
      )
    : apiData(
        await createRoomDistanceModelsApiV1RoomsRoomDistanceModelsPost({ client: apiClient, body }),
      );
}

export async function writeConnection(operation: ConnectionOperation) {
  const path = {
    distance_model_id: operation.distance_model_id,
    from_room_id: operation.from_room_id,
    to_room_id: operation.to_room_id,
  };
  if (operation.kind === "delete") {
    apiVoid(
      await deleteRoomConnectionsApiV1RoomsRoomConnectionsDistanceModelIdFromRoomIdToRoomIdDelete({
        client: apiClient,
        path,
      }),
    );
    return null;
  }
  if (operation.kind === "update")
    return apiData(
      await patchRoomConnectionsApiV1RoomsRoomConnectionsDistanceModelIdFromRoomIdToRoomIdPatch({
        client: apiClient,
        path,
        body: { relative_cost: operation.cost },
      }),
    );
  return apiData(
    await createRoomConnectionsApiV1RoomsRoomConnectionsPost({
      client: apiClient,
      body: { ...path, relative_cost: operation.cost },
    }),
  );
}
