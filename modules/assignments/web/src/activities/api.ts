import type {
  ActivityCatalogItem,
  ActivityCatalogPage,
  ActivityRead,
  ActivityResult,
  AnswerReceipt,
  AttemptRead,
  ContextCreate,
  ContextRead,
  ControlLive,
  ConvertedGrade,
  ConvertGradeInput,
  CreateActivity,
  CreateActivityRevision,
  CreateLive,
  GradeProposalInput,
  GradeProposalRead,
  JoinByCode,
  JoinReceipt,
  LiveAnswerInput,
  LiveCatalogPage,
  LiveContextRead,
  LiveParticipantRead,
  LiveProgress,
  LiveProjection,
  LiveRead,
  SaveAttempt,
  StudentActivityRead,
  StudentLiveRead,
  TeacherActivityRead,
  UpdateActivityDraft,
} from "@bod/api-client";

import { readContextApiV1ActivitiesVersionsVersionIdContextGet } from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiNullableData,
  collectPages,
  recentListOptions,
  request,
  useAuthStore,
  useDomainCommand,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { queryOptions, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

const scope = "assignment-activities";
const path = "/api/v1/activities";

async function catalogRows<T>(
  read: (cursor?: string) => Promise<{ items: T[]; has_more: boolean; next_cursor: string | null }>,
) {
  const rows: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await read(cursor);
    rows.push(...page.items);
    if (!page.has_more || !page.next_cursor || seen.has(page.next_cursor)) break;
    cursor = page.next_cursor;
    seen.add(cursor);
  } while (cursor);
  return rows;
}

export const activityQueries = {
  catalog: (own: boolean, archived: boolean, status?: ActivityCatalogItem["status"]) =>
    queryOptions({
      queryKey: [scope, "catalog", own, archived, status],
      ...recentListOptions,
      queryFn: ({ signal }) =>
        catalogRows<ActivityCatalogItem>((cursor) =>
          request<ActivityCatalogPage>("GET", `${path}/catalog`, {
            signal,
            query: {
              own_only: String(own),
              include_archived: String(archived),
              limit: 100,
              ...(status ? { status } : {}),
              ...(cursor ? { cursor } : {}),
            },
          }),
        ),
    }),
  liveCatalog: (own: boolean, completed: boolean) =>
    queryOptions({
      queryKey: [scope, "live-catalog", own, completed],
      ...recentListOptions,
      staleTime: 0,
      queryFn: ({ signal }) =>
        catalogRows<LiveContextRead>((cursor) =>
          request<LiveCatalogPage>("GET", `${path}/live/catalog`, {
            signal,
            query: {
              own_only: String(own),
              include_completed: String(completed),
              limit: 100,
              ...(cursor ? { cursor } : {}),
            },
          }),
        ),
    }),
  teacher: (id: string) =>
    queryOptions({
      queryKey: [scope, "teacher", id],
      gcTime: 0,
      refetchOnWindowFocus: false,
      enabled: !!id,
      queryFn: ({ signal }) =>
        request<TeacherActivityRead>("GET", `${path}/versions/${id}`, { signal }),
    }),
  proposal: (id: string) =>
    queryOptions({
      queryKey: [scope, "proposal", id],
      gcTime: 0,
      enabled: !!id,
      queryFn: ({ signal }) =>
        request<GradeProposalRead>("GET", `${path}/grade-proposals/${id}`, { signal }),
    }),
  context: (version: string) =>
    queryOptions({
      queryKey: [scope, "context", version],
      gcTime: 0,
      queryFn: async ({ signal }) => {
        return apiNullableData(
          await readContextApiV1ActivitiesVersionsVersionIdContextGet({
            client: apiClient,
            signal,
            path: { version_id: version },
          }),
        );
      },
    }),
  results: (version: string, offset: number, day?: string) =>
    queryOptions({
      queryKey: [scope, "results", version, offset, day],
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<ActivityResult[]>("GET", `${path}/versions/${version}/results`, {
          signal,
          query: { offset, limit: 30, ...(day ? { graded_on: day } : {}) },
        }),
    }),
  contexts: (context: { lesson_occurrence_id: string } | { channel_id: string } | null) =>
    queryOptions({
      queryKey: [scope, "contexts", context],
      enabled: !!context,
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<LiveContextRead[]>("GET", `${path}/live/contexts`, {
          signal,
          query: context ?? {},
        }),
    }),
  host: (id: string) =>
    queryOptions({
      queryKey: [scope, "host", id],
      gcTime: 0,
      queryFn: ({ signal }) => request<LiveProgress>("GET", `${path}/live/${id}/host`, { signal }),
      refetchInterval: (query) =>
        query.state.error || query.state.data?.session.status === "completed" ? false : 2000,
      refetchIntervalInBackground: false,
    }),
  participants: (id: string, offset: number, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "participants", id, offset],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<LiveParticipantRead[]>("GET", `${path}/live/${id}/participants`, {
          signal,
          query: { offset, limit: 30 },
        }),
      refetchInterval: (query) => (query.state.error ? false : 5000),
      refetchIntervalInBackground: false,
    }),
  student: () =>
    queryOptions({
      queryKey: [scope, "student"],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<StudentActivityRead[]>("GET", `${path}/versions`, {
              signal,
              query: { offset, limit },
            }),
          signal,
        ),
    }),
  attempts: (version: string) =>
    queryOptions({
      queryKey: [scope, "attempts", version],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          (offset, limit) =>
            request<AttemptRead[]>("GET", `${path}/versions/${version}/attempts`, {
              signal,
              query: { offset, limit },
            }),
          signal,
          { pageSize: 20 },
        ),
    }),
  live: (id: string, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "live", id],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) => request<StudentLiveRead>("GET", `${path}/live/${id}`, { signal }),
      refetchInterval: (query) =>
        query.state.error || query.state.data?.status === "completed" ? false : 2000,
      refetchIntervalInBackground: false,
    }),
  projection: (id: string, enabled: boolean) =>
    queryOptions({
      queryKey: [scope, "projection", id],
      enabled,
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<LiveProjection>("GET", `${path}/live/${id}/projection`, { signal }),
      refetchInterval: (query) =>
        query.state.error || query.state.data?.status === "completed" ? false : 2000,
      refetchIntervalInBackground: false,
    }),
};

export function useActivityActions() {
  const client = useQueryClient();
  const command = useDomainCommand(scope);
  const version = useRef(useAuthStore.getState().sessionVersion).current;
  const { t } = useTranslation();
  const send = async <T>(
    url: string,
    body: Record<string, unknown> = {},
    method: "POST" | "PUT" = "POST",
  ) => {
    const check = () => {
      if (version !== useAuthStore.getState().sessionVersion)
        throw Object.assign(new Error(t("command.sessionChanged")), { status: 409 });
    };
    check();
    const result = await command.mutateAsync({ path: `${path}${url}`, method, body });
    check();
    return result as T;
  };
  return {
    create: (body: Omit<CreateActivity, "command_id">) => send<ActivityRead>("/versions", body),
    update: (id: string, body: Omit<UpdateActivityDraft, "command_id">) =>
      send<ActivityRead>(`/versions/${id}`, body, "PUT"),
    archive: (id: string, revision: string) =>
      send<ActivityRead>(`/versions/${id}/archive`, { expected_revision: revision }),
    revise: (id: string, body: Omit<CreateActivityRevision, "command_id">) =>
      send<ActivityRead>(`/versions/${id}/revisions`, body),
    publish: (id: string, revision: string) =>
      send<ActivityRead>(`/versions/${id}/publish`, { expected_revision: revision }),
    context: async (id: string, body: Omit<ContextCreate, "command_id">) => {
      const result = await send<ContextRead>(`/versions/${id}/context`, body);
      client.setQueryData(activityQueries.context(id).queryKey, result);
      return result;
    },
    createLive: (body: Omit<CreateLive, "command_id">) => send<LiveRead>("/live", body),
    proposeGrade: (body: Omit<GradeProposalInput, "command_id">) =>
      send<GradeProposalRead>("/grade-proposals", body),
    convertGrade: async (id: string, body: Omit<ConvertGradeInput, "command_id">) => {
      const result = await send<ConvertedGrade>(`/grade-proposals/${id}/convert`, body);
      client.setQueriesData<ActivityResult[]>({ queryKey: [scope, "results"] }, (rows) =>
        rows?.map((row) =>
          row.attempt_id === result.attempt_id ? { ...row, grade_id: result.grade_id } : row,
        ),
      );
      void client.invalidateQueries({ queryKey: ["grading"] });
      void client.invalidateQueries({
        queryKey: [...workspaceKey, "all-records", "student_grades"],
      });
      return result;
    },
    control: (id: string, body: Omit<ControlLive, "command_id">) =>
      send<LiveRead>(`/live/${id}/control`, body),
    joinCode: (id: string, revision: string) =>
      send<LiveRead>(`/live/${id}/join-code`, { expected_revision: revision }),
    start: (id: string) => send<AttemptRead>(`/versions/${id}/attempts`),
    save: (id: string, body: Omit<SaveAttempt, "command_id">) =>
      send<AttemptRead>(`/attempts/${id}/save`, body),
    submit: (id: string, revision: string) =>
      send<AttemptRead>(`/attempts/${id}/submit`, { expected_revision: revision }),
    joinByCode: (body: Omit<JoinByCode, "command_id">) =>
      send<JoinReceipt>("/live/join-by-code", body),
    join: (id: string) => send<{ joined: boolean }>(`/live/${id}/join`),
    answer: (id: string, body: Omit<LiveAnswerInput, "command_id">) =>
      send<AnswerReceipt>(`/live/${id}/answers`, body),
  };
}
