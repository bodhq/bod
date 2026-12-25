import type { EnrollmentAssignmentImpactRequest } from "@bod/api-client";

import { enrollmentAssignmentImpactApiV1AssignmentsEnrollmentImpactPost } from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export const loadImpact = async (
  body: EnrollmentAssignmentImpactRequest,
  query: { offset: number; limit: number },
  signal: AbortSignal,
) =>
  apiData(
    await enrollmentAssignmentImpactApiV1AssignmentsEnrollmentImpactPost({
      client: apiClient,
      body,
      query,
      signal,
    }),
  );
