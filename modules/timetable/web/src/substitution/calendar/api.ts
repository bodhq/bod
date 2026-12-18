import type {
  ApplyTeachingImpact,
  CalendarEventTeachingImpact,
  EnrollmentTeachingImpactRead,
  EnrollmentTeachingImpactRequest,
  EventRead,
  RevertTeachingImpact,
  TeachingImpactDecision,
  TeachingImpactSelectionPreview,
} from "@bod/api-client";

import { previewSelectedImpactApiV1TimetableCalendarEventsEventIdTeachingImpactPreviewPost } from "@bod/api-client/sdk.gen";
import {
  addDays,
  apiClient,
  apiData,
  collectPages,
  request,
  schoolInstant,
  useDomainCommand,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";

const scope = "timetable-event-impact";
const path = "/api/v1/timetable/calendar-events";

export const eventImpactQueries = {
  events: (from: string, to: string, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "events", from, to],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<EventRead[]>("GET", "/api/v1/school-calendar/events", {
              signal,
              query: {
                date_from: schoolInstant(`${from}T00:00`),
                date_to: schoolInstant(`${addDays(to, 1)}T00:00`),
                offset,
                limit,
              },
            }),
          signal,
        ),
    }),
  preview: (event: string, offset: number, occurrence?: string | null) =>
    queryOptions({
      queryKey: [scope, "preview", event, occurrence, offset],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<CalendarEventTeachingImpact>("GET", `${path}/${event}/teaching-impact`, {
          signal,
          query: { offset, limit: 30, ...(occurrence ? { occurrence_id: occurrence } : {}) },
        }),
    }),
  decisions: (event: string, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "decisions", event],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<TeachingImpactDecision[]>("GET", `${path}/${event}/teaching-impact/decisions`, {
              signal,
              query: { offset, limit },
            }),
          signal,
        ),
    }),
  enrollment: (body: EnrollmentTeachingImpactRequest, offset: number, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "enrollment", body, offset],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<EnrollmentTeachingImpactRead>(
          "POST",
          "/api/v1/timetable/enrollment-teaching-impact",
          { signal, body, query: { offset, limit: 30 } },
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
  const send = async (url: string, body: Record<string, unknown>) => {
    let result: unknown;
    try {
      result = await command.mutateAsync({ path: url, body });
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
      send(`${path}/${event}/teaching-impact/apply`, body),
    revert: (event: string, decision: string, body: Omit<RevertTeachingImpact, "command_id">) =>
      send(`${path}/${event}/teaching-impact/${decision}/revert`, body),
  };
}
