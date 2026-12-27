import type { CommunityFormRequest } from "@bod/api-client/types.gen";

import { communityFormApiV1SystemCommunityFormPost } from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export async function requestSchoolForm(body: CommunityFormRequest) {
  return apiData(await communityFormApiV1SystemCommunityFormPost({ client: apiClient, body }));
}
