import type { ExtraDecision, ExtraProposal } from "@bod/api-client";

import {
  decideExtraApiV1TimetableExtraLessonRequestsRequestIdDecisionPost,
  extraRequestContextApiV1TimetableExtraLessonRequestsRequestIdContextGet,
  extraRequestsApiV1TimetableExtraLessonRequestsGet,
  proposeExtraApiV1TimetableExtraLessonRequestsPost,
  publicExtraLessonsApiV1TimetableExtraLessonsGet,
} from "@bod/api-client/sdk.gen";
import {
  zExtraDecision,
  zExtraProposal,
  zExtraRequestsApiV1TimetableExtraLessonRequestsGetQuery,
} from "@bod/api-client/zod.gen";
import { apiClient, apiData } from "@bod/core";

export const extraLimits = {
  page: zExtraRequestsApiV1TimetableExtraLessonRequestsGetQuery.shape.limit.parse(undefined),
  proposal: zExtraProposal.shape.note.unwrap().unwrap().maxLength ?? undefined,
  decision: zExtraDecision.shape.note.unwrap().unwrap().maxLength ?? undefined,
};

export const extraApi = {
  list: async (offset: number, signal?: AbortSignal) =>
    apiData(
      await extraRequestsApiV1TimetableExtraLessonRequestsGet({
        client: apiClient,
        query: { offset, limit: extraLimits.page },
        signal,
      }),
    ),
  context: async (id: string, signal?: AbortSignal) =>
    apiData(
      await extraRequestContextApiV1TimetableExtraLessonRequestsRequestIdContextGet({
        client: apiClient,
        path: { request_id: id },
        signal,
      }),
    ),
  create: async (body: ExtraProposal) =>
    apiData(await proposeExtraApiV1TimetableExtraLessonRequestsPost({ client: apiClient, body })),
  decide: async (id: string, body: ExtraDecision) =>
    apiData(
      await decideExtraApiV1TimetableExtraLessonRequestsRequestIdDecisionPost({
        client: apiClient,
        path: { request_id: id },
        body,
      }),
    ),
  published: async (from: string, to: string, studentId: string, signal?: AbortSignal) =>
    apiData(
      await publicExtraLessonsApiV1TimetableExtraLessonsGet({
        client: apiClient,
        signal,
        query: {
          date_from: from,
          date_to: to,
          include_cancelled: true,
          ...(studentId ? { student_id: studentId } : {}),
        },
      }),
    ),
};
