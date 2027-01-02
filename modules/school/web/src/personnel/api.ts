import type {
  ComparePeriods,
  CompareSummary,
  Comparison,
  EmploymentRead,
  EmploymentWrite,
  ExportPreview,
  ExportSummary,
  PeriodComparison,
  PeriodSummary,
  Summary,
  TeachingCapacity,
  WorkplaceCreate,
  WorkplaceRead,
} from "@bod/api-client";

import {
  capacityApiV1SchoolPersonnelTeachingCapacityGet,
  compareSummaryApiV1SchoolPersonnelSummaryComparePost,
  createWorkplaceApiV1SchoolPersonnelWorkplacesPost,
  exportPreviewApiV1SchoolPersonnelSummaryExportPreviewGet,
  exportSummaryApiV1SchoolPersonnelSummaryExportPost,
  historyApiV1SchoolPersonnelEmploymentsGet,
  periodComparisonApiV1SchoolPersonnelSummaryPeriodComparePost,
  periodSummaryApiV1SchoolPersonnelSummaryPeriodGet,
  summaryApiV1SchoolPersonnelSummaryGet,
  workplacesApiV1SchoolPersonnelWorkplacesGet,
  writeEmploymentApiV1SchoolPersonnelEmploymentsPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, useDomainCommand } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const personnelScope = "school-personnel";

export const personnelQueries = {
  workplaces: (institutionId: string, enabled = true) =>
    queryOptions({
      queryKey: [personnelScope, "workplaces", institutionId],
      enabled: enabled && !!institutionId,
      queryFn: async ({ signal }): Promise<WorkplaceRead[]> =>
        apiData(
          await workplacesApiV1SchoolPersonnelWorkplacesGet({
            client: apiClient,
            signal,
            query: { institution_id: institutionId },
          }),
        ),
    }),
  employments: (personId: string, offset = 0, limit = 50, enabled = true) =>
    queryOptions({
      queryKey: [personnelScope, "employments", personId, offset, limit],
      enabled: enabled && !!personId,
      gcTime: 0,
      queryFn: async ({ signal }): Promise<EmploymentRead[]> =>
        apiData(
          await historyApiV1SchoolPersonnelEmploymentsGet({
            client: apiClient,
            signal,
            query: { person_id: personId, offset, limit },
          }),
        ),
    }),
  teachingCapacity: (organizationId: string, asOf: string, enabled = true) =>
    queryOptions({
      queryKey: [personnelScope, "teaching-capacity", organizationId, asOf],
      enabled: enabled && !!organizationId && !!asOf,
      queryFn: async ({ signal }): Promise<TeachingCapacity[]> =>
        apiData(
          await capacityApiV1SchoolPersonnelTeachingCapacityGet({
            client: apiClient,
            signal,
            query: { organization_id: organizationId, as_of: asOf },
          }),
        ),
    }),
  summary: (organizationId: string, asOf: string, enabled = true) =>
    queryOptions({
      queryKey: [personnelScope, "summary", organizationId, asOf],
      enabled: enabled && !!organizationId && !!asOf,
      gcTime: 0,
      queryFn: async ({ signal }): Promise<Summary> =>
        apiData(
          await summaryApiV1SchoolPersonnelSummaryGet({
            client: apiClient,
            signal,
            query: { organization_id: organizationId, as_of: asOf },
          }),
        ),
    }),
  exportPreview: (organizationId: string, asOf: string, enabled = true) =>
    queryOptions({
      queryKey: [personnelScope, "export-preview", organizationId, asOf],
      enabled: enabled && !!organizationId && !!asOf,
      gcTime: 0,
      retry: false,
      queryFn: async ({ signal }): Promise<ExportPreview> =>
        apiData(
          await exportPreviewApiV1SchoolPersonnelSummaryExportPreviewGet({
            client: apiClient,
            signal,
            query: { organization_id: organizationId, as_of: asOf },
          }),
        ),
    }),
  periodSummary: (organizationId: string, validFrom: string, validTo: string, enabled = true) =>
    queryOptions({
      queryKey: [personnelScope, "period-summary", organizationId, validFrom, validTo],
      enabled: enabled && !!organizationId && !!validFrom && !!validTo && validFrom < validTo,
      gcTime: 0,
      queryFn: async ({ signal }): Promise<PeriodSummary> =>
        apiData(
          await periodSummaryApiV1SchoolPersonnelSummaryPeriodGet({
            client: apiClient,
            signal,
            query: {
              organization_id: organizationId,
              valid_from: validFrom,
              valid_to: validTo,
            },
          }),
        ),
    }),
};

export async function comparePersonnelSummary(body: CompareSummary): Promise<Comparison> {
  return apiData(
    await compareSummaryApiV1SchoolPersonnelSummaryComparePost({
      client: apiClient,
      body,
    }),
  );
}

export async function exportPersonnelSummary(body: ExportSummary): Promise<Summary> {
  return apiData(
    await exportSummaryApiV1SchoolPersonnelSummaryExportPost({
      client: apiClient,
      body,
    }),
  );
}

export async function comparePersonnelPeriods(body: ComparePeriods): Promise<PeriodComparison> {
  return apiData(
    await periodComparisonApiV1SchoolPersonnelSummaryPeriodComparePost({
      client: apiClient,
      body,
    }),
  );
}

export function usePersonnelActions() {
  const command = useDomainCommand(personnelScope);
  return {
    createWorkplace: (body: Omit<WorkplaceCreate, "command_id">) =>
      command.mutateAsync({
        key: [personnelScope, "workplaces", body.institution_id],
        body,
        execute: async (command_id) =>
          apiData(
            await createWorkplaceApiV1SchoolPersonnelWorkplacesPost({
              client: apiClient,
              body: { ...body, command_id },
            }),
          ),
      }) as Promise<WorkplaceRead>,
    writeEmployment: (body: Omit<EmploymentWrite, "command_id">) =>
      command.mutateAsync({
        key: [personnelScope, "employments", body.person_id],
        body,
        execute: async (command_id) =>
          apiData(
            await writeEmploymentApiV1SchoolPersonnelEmploymentsPost({
              client: apiClient,
              body: { ...body, command_id },
            }),
          ),
      }) as Promise<EmploymentRead>,
  };
}
