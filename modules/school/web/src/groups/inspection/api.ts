import {
  candidatesApiV1SchoolTeachingGroupsGroupIdCandidatesGet,
  completenessApiV1SchoolGroupDivisionsDivisionIdCompletenessGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const groupInspectionQueries = {
  completeness: (division: string) =>
    queryOptions({
      queryKey: [...workspaceKey, "division-completeness", division],
      queryFn: async ({ signal }) =>
        apiData(
          await completenessApiV1SchoolGroupDivisionsDivisionIdCompletenessGet({
            client: apiClient,
            signal,
            path: { division_id: division },
          }),
        ),
    }),
  candidates: (
    group: string,
    day: string,
    search: string,
    excludeMembers: boolean,
    offset: number,
    enabled: boolean,
  ) =>
    queryOptions({
      queryKey: [...workspaceKey, "group-candidates", group, day, search, excludeMembers, offset],
      queryFn: async ({ signal }) =>
        apiData(
          await candidatesApiV1SchoolTeachingGroupsGroupIdCandidatesGet({
            client: apiClient,
            signal,
            path: { group_id: group },
            query: { on_date: day, q: search, exclude_members: excludeMembers, offset, limit: 20 },
          }),
        ),
      enabled,
      gcTime: 0,
    }),
};
