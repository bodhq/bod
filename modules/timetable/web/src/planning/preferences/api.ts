import type { PlanningCommand } from "@bod/api-client/types.gen";

import {
  applyPreferenceDefaultsApiV1TimetableTimetableVersionsVersionIdPreferenceDefaultsPost,
  preferenceDefaultsApiV1TimetablePreferenceDefaultsGet,
  prioritiesApiV1TimetableTimetableVersionsVersionIdPlanningPrioritiesGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export type { PreferenceDefault, PreferenceProfile } from "@bod/api-client/types.gen";

export async function getPlanningPriorities(versionId: string, signal?: AbortSignal) {
  return apiData(
    await prioritiesApiV1TimetableTimetableVersionsVersionIdPlanningPrioritiesGet({
      client: apiClient,
      signal,
      path: { version_id: versionId },
    }),
  );
}

export async function getPreferenceProfile(signal?: AbortSignal) {
  return apiData(
    await preferenceDefaultsApiV1TimetablePreferenceDefaultsGet({ client: apiClient, signal }),
  );
}

export async function applyPreferenceDefaults(versionId: string, body: PlanningCommand) {
  return apiData(
    await applyPreferenceDefaultsApiV1TimetableTimetableVersionsVersionIdPreferenceDefaultsPost({
      client: apiClient,
      path: { version_id: versionId },
      body,
    }),
  );
}

export const preferenceProfileQuery = queryOptions({
  queryKey: [...workspaceKey, "preference-defaults"],
  queryFn: ({ signal }) => getPreferenceProfile(signal),
  staleTime: Infinity,
});
