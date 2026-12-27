import type {
  EquipmentRead,
  EquipmentRemove,
  EquipmentSet,
  EquipmentTypeCreate,
  EquipmentTypeRead,
  EquipmentTypeUpdate,
} from "@bod/api-client";

import {
  collectPages,
  request,
  useCollectionSeries,
  useDomainCommand,
  workspaceKey,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

const path = "/api/v1/rooms/equipment";

export const useEquipmentTypes = () =>
  useQuery({
    queryKey: [...workspaceKey, "room-equipment-types"],
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<EquipmentTypeRead[]>("GET", `${path}/types`, {
            signal,
            query: { offset, limit },
          }),
        signal,
      ),
  });

export const useRoomEquipment = (roomId: string) =>
  useCollectionSeries<EquipmentRead>("module-records", `${path}/fixed`, { room_id: roomId });

export function useEquipmentActions() {
  const command = useDomainCommand("module-records");
  return {
    ...command,
    createType: (body: Omit<EquipmentTypeCreate, "command_id">) =>
      command.mutateAsync({ path: `${path}/types`, body }),
    updateType: (code: string, body: Omit<EquipmentTypeUpdate, "command_id">) =>
      command.mutateAsync({
        method: "PATCH",
        path: `${path}/types/${encodeURIComponent(code)}`,
        body,
      }),
    set: (body: Omit<EquipmentSet, "command_id">) =>
      command.mutateAsync({ path: `${path}/fixed`, body }),
    remove: (body: Omit<EquipmentRemove, "command_id">) =>
      command.mutateAsync({ path: `${path}/fixed/remove`, body }),
  };
}
