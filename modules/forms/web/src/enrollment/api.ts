import type { EnrollmentFormImpactRequest } from "@bod/api-client";

import { enrollmentFormImpactApiV1FormsEnrollmentImpactPost } from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const loadImpact = async (
  body: EnrollmentFormImpactRequest,
  query: { offset: number; limit: number },
  signal: AbortSignal,
) =>
  apiData(
    await enrollmentFormImpactApiV1FormsEnrollmentImpactPost({
      client: apiClient,
      body,
      query,
      signal,
    }),
  );
