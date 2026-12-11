import type {
  ReservationRead,
  Reserve,
  ResourceCreate,
  ResourceRead,
  RevisionCommand,
} from "@bod/api-client";

import { useDomainCommand, usePagedCollection } from "@bod/core";
export const useReservations = () =>
  usePagedCollection<ReservationRead>("reservations", "/api/v1/reservations");
export const useResources = () =>
  usePagedCollection<ResourceRead>("reservations", "/api/v1/reservations/resources");
export function useReservationActions() {
  const command = useDomainCommand("reservations");
  return {
    ...command,
    reserve: (body: Omit<Reserve, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/reservations", body }),
    createResource: (body: Omit<ResourceCreate, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/reservations/resources", body }),
    cancel: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/reservations/${id}/cancel`, body }),
  };
}
