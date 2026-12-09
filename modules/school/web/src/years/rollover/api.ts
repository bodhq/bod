import type { RevisionCommand, RolloverRequest } from "@bod/api-client/types.gen";

import {
  confirmApiV1SchoolYearRolloversPlanIdConfirmPost,
  previewApiV1SchoolYearRolloversPreviewsPost,
  stateApiV1SchoolYearRolloversPlanIdGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const rolloverApi = {
  preview: async (body: RolloverRequest) =>
    apiData(await previewApiV1SchoolYearRolloversPreviewsPost({ client: apiClient, body })),
  state: async (id: string, offset = 0, signal?: AbortSignal) =>
    apiData(
      await stateApiV1SchoolYearRolloversPlanIdGet({
        client: apiClient,
        path: { plan_id: id },
        query: { offset, limit: 100 },
        signal,
      }),
    ),
  confirm: async (id: string, body: RevisionCommand) =>
    apiData(
      await confirmApiV1SchoolYearRolloversPlanIdConfirmPost({
        client: apiClient,
        path: { plan_id: id },
        body,
      }),
    ),
};
