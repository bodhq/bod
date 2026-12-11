import type {
  AssignmentRequestCreate,
  AssignmentRequestDecision,
  AssignmentRequestRead,
} from "@bod/api-client";

import { useDomainCommand, usePagedCollection } from "@bod/core";

const path = "/api/v1/timetable/assignment-requests";
export const useAssignmentRequests = () =>
  usePagedCollection<AssignmentRequestRead>("timetable", path);
export function useAssignmentRequestActions() {
  const command = useDomainCommand("timetable");
  return {
    ...command,
    create: (body: Omit<AssignmentRequestCreate, "command_id">) =>
      command.mutateAsync({ path, body }),
    decide: (
      row: AssignmentRequestRead,
      decision: AssignmentRequestDecision["decision"],
      note: string,
    ) =>
      command.mutateAsync({
        path: `${path}/${row.id}/decision`,
        body: { expected_revision: row.revision, decision, note: note.trim() || null },
      }),
  };
}
