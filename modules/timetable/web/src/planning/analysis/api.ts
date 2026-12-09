import type { ReadinessFinding } from "@bod/api-client/types.gen";

import {
  analysisApiV1TimetableTimetableVersionsVersionIdAnalysisGet,
  diagnosticsApiV1TimetableTimetableVersionsVersionIdDiagnosticsGet,
  schoolReadinessApiV1TimetableTimetableVersionsVersionIdReadinessGet,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData } from "@bod/core";

export async function getVersionDiagnostics(versionId: string, signal?: AbortSignal) {
  return apiData(
    await diagnosticsApiV1TimetableTimetableVersionsVersionIdDiagnosticsGet({
      client: apiClient,
      signal,
      path: { version_id: versionId },
    }),
  );
}

export async function getTimetableAnalysis(
  versionId: string,
  query: {
    date_from: string;
    date_to: string;
    entity_type: "school" | "class" | "group" | "teacher" | "room";
    entity_id?: string;
    offset: number;
    issue_offset?: number;
  },
  signal?: AbortSignal,
) {
  return apiData(
    await analysisApiV1TimetableTimetableVersionsVersionIdAnalysisGet({
      client: apiClient,
      path: { version_id: versionId },
      query: { ...query, limit: 50, issue_limit: 20 },
      signal,
    }),
  );
}

export type ReadinessFilters = {
  status?: ReadinessFinding["status"];
  resource_type?: ReadinessFinding["resource_type"];
  cycle_week_id?: string;
  code?: string;
};

export async function getSchoolReadiness(
  versionId: string,
  offset: number,
  signal?: AbortSignal,
  filters: ReadinessFilters = {},
) {
  return apiData(
    await schoolReadinessApiV1TimetableTimetableVersionsVersionIdReadinessGet({
      client: apiClient,
      path: { version_id: versionId },
      query: { offset, limit: 50, ...filters },
      signal,
    }),
  );
}
