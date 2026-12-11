import {
  readCycleApiV1TimetableTeachingPlansPlanIdCycleGet,
  writeCycleApiV1TimetableTeachingPlansPlanIdCyclePut,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const cycleApi = {
  readCycle: async (
    options: Omit<
      NonNullable<Parameters<typeof readCycleApiV1TimetableTeachingPlansPlanIdCycleGet>[0]>,
      "client"
    >,
  ) =>
    apiData(
      await readCycleApiV1TimetableTeachingPlansPlanIdCycleGet({ ...options, client: apiClient }),
    ),
  replaceCycle: async (
    options: Omit<
      NonNullable<Parameters<typeof writeCycleApiV1TimetableTeachingPlansPlanIdCyclePut>[0]>,
      "client"
    >,
  ) =>
    apiData(
      await writeCycleApiV1TimetableTeachingPlansPlanIdCyclePut({ ...options, client: apiClient }),
    ),
};
