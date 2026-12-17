import {
  readChannelLinkApiV1AssignmentsAssignmentIdChannelLinkGet,
  readLessonLinkApiV1AssignmentsAssignmentIdLessonLinkGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, apiNullableData } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const connectionQueries = {
  lesson: (id: string) =>
    queryOptions({
      queryKey: ["assignments", "lesson-link", id],
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const result = await readLessonLinkApiV1AssignmentsAssignmentIdLessonLinkGet({
          client: apiClient,
          path: { assignment_id: id },
          signal,
        });
        if (result.response?.status === 404) return null;
        return apiData(result);
      },
    }),
  channel: (id: string, enabled: boolean) =>
    queryOptions({
      queryKey: ["assignments", "channel-link", id],
      enabled,
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const result = await readChannelLinkApiV1AssignmentsAssignmentIdChannelLinkGet({
          client: apiClient,
          path: { assignment_id: id },
          signal,
        });
        return apiNullableData(result);
      },
    }),
};
