import type { ReadinessFinding } from "@bod/api-client/types.gen";

import {
  analysisApiV1TimetableTimetableVersionsVersionIdAnalysisGet,
  diagnosticsApiV1TimetableTimetableVersionsVersionIdDiagnosticsGet,
  lunchBreaksApiV1TimetableTimetableVersionsVersionIdLunchBreaksGet,
  schoolReadinessApiV1TimetableTimetableVersionsVersionIdReadinessGet,
} from "@bod/api-client/sdk.gen";
import {
  zAnalysisApiV1TimetableTimetableVersionsVersionIdAnalysisGetQuery as analysisQuery,
  zSchoolReadinessApiV1TimetableTimetableVersionsVersionIdReadinessGetQuery as readinessQuery,
} from "@bod/api-client/zod.gen";
import { apiClient, apiData, PAGE_SIZE } from "@bod/core";

export async function getPlanningLunch(
  versionId: string,
  query: {
    date_from: string;
    date_to: string;
    group_id?: string;
    teacher_id?: string;
  },
  signal?: AbortSignal,
) {
  return apiData(
    await lunchBreaksApiV1TimetableTimetableVersionsVersionIdLunchBreaksGet({
      client: apiClient,
      path: { version_id: versionId },
      query,
      signal,
    }),
  );
}

export async function getVersionDiagnostics(versionId: string, signal?: AbortSignal) {
  return apiData(
    await diagnosticsApiV1TimetableTimetableVersionsVersionIdDiagnosticsGet({
      client: apiClient,
      signal,
      path: { version_id: versionId },
    }),
  );
}

export const metricPageSize = Math.min(PAGE_SIZE, analysisQuery.shape.limit.parse(undefined));
export const readinessPageSize = Math.min(PAGE_SIZE, readinessQuery.shape.limit.parse(undefined));
// Podrobné nálezy mají delší popisy než řádky metrik.
export const findingPageSize = Math.min(20, analysisQuery.shape.issue_limit.parse(undefined));

export async function getTimetableAnalysis(
  versionId: string,
  query: {
    date_from: string;
    date_to: string;
    entity_type: "school" | "class" | "group" | "teacher" | "room";
    entity_id?: string;
    offset: number;
    issue_offset?: number;
    metric_code?: string;
    metric_group?: "summary" | "all";
    metric_entity_type?: "teacher" | "student";
    minimum_value?: number;
    metric_sort?: "source" | "value_desc" | "value_asc";
  },
  signal?: AbortSignal,
) {
  return apiData(
    await analysisApiV1TimetableTimetableVersionsVersionIdAnalysisGet({
      client: apiClient,
      path: { version_id: versionId },
      query: { ...query, limit: metricPageSize, issue_limit: findingPageSize },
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
      query: { offset, limit: readinessPageSize, ...filters },
      signal,
    }),
  );
}
