import type { ChangeEvent, CreateEvent, EventRead } from "@bod/api-client";

import { useDomainCommand, usePagedCollection } from "@bod/core";
export const useEvents = (date_from: string, date_to: string) =>
  usePagedCollection<EventRead>("calendar", "/api/v1/school-calendar/events", {
    date_from,
    date_to,
  });
export function useEventActions() {
  const command = useDomainCommand("calendar");
  return {
    ...command,
    create: (body: Omit<CreateEvent, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/school-calendar/events", body }),
    change: (id: string, body: Omit<ChangeEvent, "command_id">) =>
      command.mutateAsync({ method: "PATCH", path: `/api/v1/school-calendar/events/${id}`, body }),
  };
}
