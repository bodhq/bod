import type {
  ApplyTeachingImpact,
  EnrollmentTeachingImpactRequest,
  RevertTeachingImpact,
  TeachingImpactDecision,
  TeachingImpactSelectionPreview,
} from "@bod/api-client";

import {
  applyEventTeachingImpactApiV1TimetableCalendarEventsEventIdTeachingImpactApplyPost,
  calendarEventTeachingImpactApiV1TimetableCalendarEventsEventIdTeachingImpactGet,
  enrollmentTeachingImpactApiV1TimetableEnrollmentTeachingImpactPost,
  eventsApiV1SchoolCalendarEventsGet,
  listEventTeachingImpactsApiV1TimetableCalendarEventsEventIdTeachingImpactDecisionsGet,
  previewSelectedImpactApiV1TimetableCalendarEventsEventIdTeachingImpactPreviewPost,
  revertEventTeachingImpactApiV1TimetableCalendarEventsEventIdTeachingImpactImpactIdRevertPost,
} from "@bod/api-client/sdk.gen";
import {
  zApplyTeachingImpact,
  zCalendarEventTeachingImpactApiV1TimetableCalendarEventsEventIdTeachingImpactGetQuery,
  zEnrollmentTeachingImpactApiV1TimetableEnrollmentTeachingImpactPostQuery,
  zEventsApiV1SchoolCalendarEventsGetQuery,
  zListEventTeachingImpactsApiV1TimetableCalendarEventsEventIdTeachingImpactDecisionsGetQuery,
  zRevertTeachingImpact,
  zTeachingImpactSelectionPreview,
} from "@bod/api-client/zod.gen";
import {
  addDays,
  apiClient,
  apiData,
  collectPages,
  schoolInstant,
  useDomainCommand,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";

const scope = "timetable-event-impact";
const previewShape = zTeachingImpactSelectionPreview.shape;
const applyShape = zApplyTeachingImpact.shape;
export const impactLimits = {
  events: zEventsApiV1SchoolCalendarEventsGetQuery.shape.limit.parse(undefined),
  preview:
    zCalendarEventTeachingImpactApiV1TimetableCalendarEventsEventIdTeachingImpactGetQuery.shape.limit.parse(
      undefined,
    ),
  enrollment:
    zEnrollmentTeachingImpactApiV1TimetableEnrollmentTeachingImpactPostQuery.shape.limit.parse(
      undefined,
    ),
  history:
    zListEventTeachingImpactsApiV1TimetableCalendarEventsEventIdTeachingImpactDecisionsGetQuery.shape.limit.parse(
      undefined,
    ),
  reason: applyShape.reason.maxLength ?? undefined,
  revert: zRevertTeachingImpact.shape.reason.maxLength ?? undefined,
  selection: Math.min(
    ...[
      previewShape.lessons,
      previewShape.extra_lesson_ids,
      applyShape.lessons,
      applyShape.extra_lesson_ids,
    ].map((field) => field.unwrap().toJSONSchema().maxItems ?? Infinity),
  ),
};

export const eventImpactQueries = {
  events: (from: string, to: string, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "events", from, to],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await eventsApiV1SchoolCalendarEventsGet({
                client: apiClient,
                signal,
                query: {
                  date_from: schoolInstant(`${from}T00:00`),
                  date_to: schoolInstant(`${addDays(to, 1)}T00:00`),
                  offset,
                  limit,
                },
              }),
            ),
          signal,
        ),
    }),
  preview: (event: string, offset: number, occurrence?: string | null) =>
    queryOptions({
      queryKey: [scope, "preview", event, occurrence, offset],
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await calendarEventTeachingImpactApiV1TimetableCalendarEventsEventIdTeachingImpactGet({
            client: apiClient,
            path: { event_id: event },
            signal,
            query: {
              offset,
              limit: impactLimits.preview,
              ...(occurrence ? { occurrence_id: occurrence } : {}),
            },
          }),
        ),
    }),
  decisions: (event: string, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "decisions", event],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) =>
            apiData(
              await listEventTeachingImpactsApiV1TimetableCalendarEventsEventIdTeachingImpactDecisionsGet(
                {
                  client: apiClient,
                  path: { event_id: event },
                  signal,
                  query: { offset, limit },
                },
              ),
            ),
          signal,
        ),
    }),
  enrollment: (body: EnrollmentTeachingImpactRequest, offset: number, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "enrollment", body, offset],
      enabled,
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await enrollmentTeachingImpactApiV1TimetableEnrollmentTeachingImpactPost({
            client: apiClient,
            signal,
            body,
            query: { offset, limit: impactLimits.enrollment },
          }),
        ),
    }),
};

export function useSelectionPreview(event: string) {
  return useMutation({
    mutationFn: async (body: TeachingImpactSelectionPreview) =>
      apiData(
        await previewSelectedImpactApiV1TimetableCalendarEventsEventIdTeachingImpactPreviewPost({
          client: apiClient,
          path: { event_id: event },
          body,
        }),
      ),
  });
}

const reasons = {
  calendar_teaching_impact_stale: "eventImpact.stale",
  calendar_teaching_impact_conflict: "eventImpact.conflict",
  calendar_teaching_impact_not_active: "eventImpact.notActive",
  calendar_teaching_impact_selection_invalid: "eventImpact.invalidSelection",
  calendar_teaching_impact_scope_invalid: "eventImpact.invalidSelection",
  calendar_teaching_impact_classbook_conflict: "eventImpact.extraRecorded",
  calendar_teaching_impact_unavailable: "eventImpact.unavailable",
  calendar_teaching_impact_extra_permission: "eventImpact.extraPermission",
  calendar_teaching_impact_indirect_group: "eventImpact.partial",
  calendar_teaching_impact_lesson_not_future: "eventImpact.past",
  calendar_teaching_impact_already_applied: "eventImpact.alreadyApplied",
  calendar_teaching_impact_coverage_incomplete: "eventImpact.incomplete",
  calendar_teaching_impact_permission: "eventImpact.readOnly",
  calendar_teaching_impact_no_applicable_lessons: "eventImpact.notEligible",
  calendar_occurrence_cancelled: "eventImpact.cancelled",
  calendar_event_not_active: "eventImpact.unavailable",
} as const;

export const impactReason = (code?: string) =>
  code && Object.hasOwn(reasons, code) ? reasons[code as keyof typeof reasons] : undefined;

export function useEventImpactActions() {
  const command = useDomainCommand(scope);
  const client = useQueryClient();
  const { t } = useTranslation("timetable");
  const send = async (
    key: string[],
    body: Record<string, unknown>,
    execute: (commandId: string) => Promise<TeachingImpactDecision>,
  ) => {
    let result: unknown;
    try {
      result = await command.mutateAsync({ key, body, execute });
    } catch (error) {
      const failure = error as {
        reason?: string;
        status?: number;
        code?: string;
        context?: Record<string, unknown>;
      };
      const key = impactReason(failure.reason);
      if (!key) throw error;
      throw Object.assign(new Error(t(key), { cause: error }), {
        status: failure.status,
        code: failure.code,
        reason: failure.reason,
        context: failure.context,
      });
    }
    await Promise.all(
      [workspaceKey, ["calendar"], ["classbook"], ["communication"], ["assignments"]].map(
        (queryKey) => client.invalidateQueries({ queryKey }),
      ),
    );
    return result as TeachingImpactDecision;
  };
  return {
    apply: (event: string, body: Omit<ApplyTeachingImpact, "command_id">) =>
      send(["apply", event], body, async (command_id) =>
        apiData(
          await applyEventTeachingImpactApiV1TimetableCalendarEventsEventIdTeachingImpactApplyPost({
            client: apiClient,
            path: { event_id: event },
            body: { ...body, command_id },
          }),
        ),
      ),
    revert: (event: string, decision: string, body: Omit<RevertTeachingImpact, "command_id">) =>
      send(["revert", event, decision], body, async (command_id) =>
        apiData(
          await revertEventTeachingImpactApiV1TimetableCalendarEventsEventIdTeachingImpactImpactIdRevertPost(
            {
              client: apiClient,
              path: { event_id: event, impact_id: decision },
              body: { ...body, command_id },
            },
          ),
        ),
      ),
  };
}

export function exceedsImpactWindow(event: { starts_at: string; ends_at: string }) {
  return Date.parse(event.ends_at) - Date.parse(event.starts_at) > 31 * 86400000;
}
