import {
  decideApiV1TimetableChangeRequestsRequestIdDecidePost,
  ownTeachingContextApiV1TimetableMyTeachingContextGet,
  proposalApiV1TimetableChangeRequestsPost,
  proposalContextApiV1TimetableChangeRequestsRequestIdContextGet,
  proposalsApiV1TimetableChangeRequestsGet,
} from "@bod/api-client/sdk.gen";
import {
  zChangeProposal,
  zProposalDecision,
  zProposalsApiV1TimetableChangeRequestsGetQuery,
} from "@bod/api-client/zod.gen";
import { apiClient, apiData } from "@bod/core";

export const requestLimits = {
  page: zProposalsApiV1TimetableChangeRequestsGetQuery.shape.limit.parse(undefined),
  reason: zChangeProposal.shape.reason.maxLength ?? undefined,
  decision: zProposalDecision.shape.note.unwrap().unwrap().maxLength ?? undefined,
};

export const requestApi = {
  ownTeaching: async (from: string, to: string, offset: number, signal?: AbortSignal) =>
    apiData(
      await ownTeachingContextApiV1TimetableMyTeachingContextGet({
        client: apiClient,
        query: { date_from: from, date_to: to, offset },
        signal,
      }),
    ),
  requestContext: async (requestId: string, signal?: AbortSignal) =>
    apiData(
      await proposalContextApiV1TimetableChangeRequestsRequestIdContextGet({
        client: apiClient,
        path: { request_id: requestId },
        signal,
      }),
    ),
  propose: async (
    options: Omit<
      NonNullable<Parameters<typeof proposalApiV1TimetableChangeRequestsPost>[0]>,
      "client"
    >,
  ) => apiData(await proposalApiV1TimetableChangeRequestsPost({ ...options, client: apiClient })),
  proposals: async (
    options: Omit<
      NonNullable<Parameters<typeof proposalsApiV1TimetableChangeRequestsGet>[0]>,
      "client"
    >,
  ) => apiData(await proposalsApiV1TimetableChangeRequestsGet({ ...options, client: apiClient })),
  decide: async (
    options: Omit<
      NonNullable<Parameters<typeof decideApiV1TimetableChangeRequestsRequestIdDecidePost>[0]>,
      "client"
    >,
  ) =>
    apiData(
      await decideApiV1TimetableChangeRequestsRequestIdDecidePost({
        ...options,
        client: apiClient,
      }),
    ),
};

// v jednom dni mohou byt i nahrazene a vyrazene hodiny
export async function findOwnLesson(from: string, to: string, occurrenceId: string) {
  let page = await requestApi.ownTeaching(from, to, 0);
  if (page.offset !== 0) return null;
  const revision = page.revision;
  while (page.revision === revision) {
    const lesson = page.lessons.find((row) => row.lesson_occurrence_id === occurrenceId);
    if (lesson) return { lesson, revision };
    const next: number = page.offset + page.lessons.length;
    if (!page.lessons.length || next >= page.total) break;
    page = await requestApi.ownTeaching(from, to, next);
    if (page.offset !== next) break;
  }
  return null;
}
