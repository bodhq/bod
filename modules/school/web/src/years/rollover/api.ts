import type { RevisionCommand, RolloverRequest } from "@bod/api-client/types.gen";

import {
  confirmApiV1SchoolYearRolloversPlanIdConfirmPost,
  previewApiV1SchoolYearRolloversPreviewsPost,
  stateApiV1SchoolYearRolloversPlanIdGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const rolloverPageSize = 10;

export const rolloverApi = {
  preview: async (body: RolloverRequest) =>
    apiData(
      await previewApiV1SchoolYearRolloversPreviewsPost({
        client: apiClient,
        body,
        query: { offset: 0, limit: rolloverPageSize },
      }),
    ),
  state: async (id: string, offset = 0, signal?: AbortSignal) =>
    apiData(
      await stateApiV1SchoolYearRolloversPlanIdGet({
        client: apiClient,
        path: { plan_id: id },
        query: { offset, limit: rolloverPageSize },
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
