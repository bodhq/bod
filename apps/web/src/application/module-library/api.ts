import type {
  CommunityFormRequest,
  SummaryDecision,
  SummaryExecution,
} from "@bod/api-client/types.gen";

import {
  checkRecordSummaryApiV1SystemCommunityRecordSummaryPost,
  communityFormApiV1SystemCommunityFormPost,
  decideSummaryAccessApiV1SystemCommunityRecordSummaryAccessPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, apiVoid } from "@bod/core";

export async function requestSchoolForm(body: CommunityFormRequest) {
  return apiData(
    await communityFormApiV1SystemCommunityFormPost({
      client: apiClient,
      body,
    }),
  );
}

export async function checkSummary(body: SummaryExecution) {
  return apiData(
    await checkRecordSummaryApiV1SystemCommunityRecordSummaryPost({
      client: apiClient,
      body,
    }),
  );
}

export async function decideSummary(body: SummaryDecision) {
  apiVoid(
    await decideSummaryAccessApiV1SystemCommunityRecordSummaryAccessPost({
      client: apiClient,
      body,
    }),
  );
}
