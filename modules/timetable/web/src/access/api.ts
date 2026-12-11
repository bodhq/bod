import type { ReadGrantCreate, ReadGrantRead } from "@bod/api-client";

import { useDomainCommand, usePagedCollection } from "@bod/core";

const path = "/api/v1/timetable/read-grants";
export const useReadGrants = () => usePagedCollection<ReadGrantRead>("timetable", path);
export function useReadGrantActions() {
  const command = useDomainCommand("timetable");
  return {
    ...command,
    create: (body: Omit<ReadGrantCreate, "command_id">) => command.mutateAsync({ path, body }),
    revoke: (grant: ReadGrantRead) =>
      command.mutateAsync({
        path: `${path}/${grant.id}/revoke`,
        body: { expected_revision: grant.revision },
      }),
  };
}
