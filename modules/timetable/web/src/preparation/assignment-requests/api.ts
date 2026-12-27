import type {
  AssignmentRequestCreate,
  AssignmentRequestDecision,
  AssignmentRequestRead,
} from "@bod/api-client";

import { choicesApiV1TimetableAssignmentRequestChoicesGet } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, collectPages, useCollectionSeries, useDomainCommand } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

const path = "/api/v1/timetable/assignment-requests";

export function useAssignmentChoices(enabled = true) {
  return useQuery({
    queryKey: ["timetable", "assignment-request-choices"],
    enabled,
    gcTime: 0,
    queryFn: ({ signal }) =>
      collectPages(
        async (offset, limit) =>
          apiData(
            await choicesApiV1TimetableAssignmentRequestChoicesGet({
              client: apiClient,
              signal,
              query: { offset, limit },
            }),
          ),
        signal,
        { pageSize: 100 },
      ),
  });
}

export const useAssignmentRequests = () =>
  useCollectionSeries<AssignmentRequestRead>("timetable", path, {}, true, undefined, "always");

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
