import { listRoomsApiV1RoomsGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages, PAGE_SIZE as limit } from "@bod/core";

export const getRooms = (signal?: AbortSignal) =>
  collectPages(
    async (offset) =>
      apiData(
        await listRoomsApiV1RoomsGet({ client: apiClient, signal, query: { offset, limit } }),
      ),
    signal,
  );
