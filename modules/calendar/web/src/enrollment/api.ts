import type { EnrollmentCalendarImpactRequest } from "@bod/api-client";

import { enrollmentCalendarImpactApiV1SchoolCalendarEnrollmentImpactPost } from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const loadImpact = async (
  body: EnrollmentCalendarImpactRequest,
  query: { offset: number; limit: number },
  signal: AbortSignal,
) =>
  apiData(
    await enrollmentCalendarImpactApiV1SchoolCalendarEnrollmentImpactPost({
      client: apiClient,
      body,
      query,
      signal,
    }),
  );
