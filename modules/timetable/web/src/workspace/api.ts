import {
  planningResourcesApiV1TimetablePlanningResourcesGet,
  schoolYearsApiV1TimetablePlanningSchoolYearsGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const workspaceApi = {
  schoolYears: async (signal?: AbortSignal) =>
    apiData(await schoolYearsApiV1TimetablePlanningSchoolYearsGet({ client: apiClient, signal })),
  resources: async (yearId: string, signal?: AbortSignal) =>
    apiData(
      await planningResourcesApiV1TimetablePlanningResourcesGet({
        client: apiClient,
        query: { school_year_id: yearId },
        signal,
      }),
    ),
};
