import type {
  ApplyDaysOff,
  CalendarBatchPreview,
  CalendarBatchResult,
  CalendarSelection,
  CzechProposals,
  UndoCalendarBatch,
} from "@bod/api-client";

import {
  applyDaysOffApiV1TimetableTeachingPlansPlanIdCalendarBatchesPost,
  calendarBatchHistoryApiV1TimetableTeachingPlansPlanIdCalendarBatchesGet,
  previewCalendarUndoApiV1TimetableTeachingPlansPlanIdCalendarBatchesBatchIdUndoPreviewPost,
  previewDaysOffApiV1TimetableTeachingPlansPlanIdCalendarBatchesPreviewPost,
  proposedDaysOffApiV1TimetableTeachingPlansPlanIdCalendarBatchesProposalsGet,
  undoCalendarBatchApiV1TimetableTeachingPlansPlanIdCalendarBatchesBatchIdUndoPost,
} from "@bod/api-client/sdk.gen";
import { apiClient, apiData, workspaceKey } from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const calendarBatchScope = [...workspaceKey, "calendar-batches"] as const;

export const calendarBatchQueries = {
  proposals: (planId: string, region: string | null, enabled = true) =>
    queryOptions({
      queryKey: [...calendarBatchScope, "proposals", planId, region ?? ""],
      enabled: enabled && !!planId,
      retry: false,
      queryFn: async ({ signal }): Promise<CzechProposals> =>
        apiData(
          await proposedDaysOffApiV1TimetableTeachingPlansPlanIdCalendarBatchesProposalsGet({
            client: apiClient,
            signal,
            path: { plan_id: planId },
            query: region ? { region } : undefined,
          }),
        ),
    }),
  preview: (planId: string, selection: CalendarSelection | null) =>
    queryOptions({
      queryKey: [...calendarBatchScope, "preview", planId, selection],
      enabled: !!planId && !!selection,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: async ({ signal }): Promise<CalendarBatchPreview> => {
        if (!selection) throw new Error("Missing calendar selection");
        return apiData(
          await previewDaysOffApiV1TimetableTeachingPlansPlanIdCalendarBatchesPreviewPost({
            client: apiClient,
            signal,
            path: { plan_id: planId },
            body: selection,
          }),
        );
      },
    }),
  history: (planId: string, enabled = true, offset = 0, limit = 50) =>
    queryOptions({
      queryKey: [...calendarBatchScope, "history", planId, offset, limit],
      enabled: enabled && !!planId,
      queryFn: async ({ signal }): Promise<CalendarBatchResult[]> =>
        apiData(
          await calendarBatchHistoryApiV1TimetableTeachingPlansPlanIdCalendarBatchesGet({
            client: apiClient,
            signal,
            path: { plan_id: planId },
            query: { offset, limit },
          }),
        ),
    }),
  undoPreview: (planId: string, batchId: string | null) =>
    queryOptions({
      queryKey: [...calendarBatchScope, "undo-preview", planId, batchId],
      enabled: !!planId && !!batchId,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: async ({ signal }): Promise<CalendarBatchPreview> => {
        if (!batchId) throw new Error("Missing calendar batch id");
        return apiData(
          await previewCalendarUndoApiV1TimetableTeachingPlansPlanIdCalendarBatchesBatchIdUndoPreviewPost(
            {
              client: apiClient,
              signal,
              path: { plan_id: planId, batch_id: batchId },
            },
          ),
        );
      },
    }),
};

export async function applyCalendarBatch(planId: string, body: ApplyDaysOff) {
  return apiData(
    await applyDaysOffApiV1TimetableTeachingPlansPlanIdCalendarBatchesPost({
      client: apiClient,
      path: { plan_id: planId },
      body,
    }),
  );
}

export async function undoCalendarBatch(planId: string, batchId: string, body: UndoCalendarBatch) {
  return apiData(
    await undoCalendarBatchApiV1TimetableTeachingPlansPlanIdCalendarBatchesBatchIdUndoPost({
      client: apiClient,
      path: { plan_id: planId, batch_id: batchId },
      body,
    }),
  );
}
