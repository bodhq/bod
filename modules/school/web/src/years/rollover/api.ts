import type { RevisionCommand, RolloverRequest } from "@bod/api-client/types.gen";

import {
  confirmApiV1SchoolYearRolloversPlanIdConfirmPost,
  previewApiV1SchoolYearRolloversPreviewsPost,
  stateApiV1SchoolYearRolloversPlanIdGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, i18n } from "@bod/core";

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
  state: async (id: string, offset = 0, signal?: AbortSignal) => {
    const state = apiData(
      await stateApiV1SchoolYearRolloversPlanIdGet({
        client: apiClient,
        path: { plan_id: id },
        query: { offset, limit: rolloverPageSize },
        signal,
      }),
    );
    if (state.id !== id || (state.result && state.result.plan_id !== id))
      throw new Error(i18n.t("school:rollover.savedAttemptUnavailable"));
    return state;
  },
  confirm: async (id: string, body: RevisionCommand) => {
    const result = apiData(
      await confirmApiV1SchoolYearRolloversPlanIdConfirmPost({
        client: apiClient,
        path: { plan_id: id },
        body,
      }),
    );
    if (result.plan_id !== id) throw new Error(i18n.t("school:rollover.savedAttemptUnavailable"));
    return result;
  },
};
