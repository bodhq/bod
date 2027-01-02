import type {
  Announcement,
  AnnouncementPlan,
  AssignmentPostPreview,
  LessonNotice,
  LessonNoticePlan,
  PublishAssignmentPost,
  ReferenceCreate,
  ReferencePreviewInput,
  ReferencePreviewRead,
  ReferenceReceipt,
  SystemPostRead,
} from "@bod/api-client";

import {
  previewAssignmentPostApiV1CommunicationSystemPostsAssignmentPublishedPreviewPost,
  readSystemReferenceApiV1CommunicationSystemPostsMessagesMessageIdReferenceGet,
  referenceDestinationsApiV1CommunicationReferencesDestinationsGet,
  referenceSourceApiV1CommunicationReferencesSourcesSourceTypeSourceIdGet,
  referenceSourcesApiV1CommunicationReferencesSourcesGet,
} from "@bod/api-client/sdk.gen";
import { zReferenceSourcesApiV1CommunicationReferencesSourcesGetQuery as referenceSourcesQuery } from "@bod/api-client/zod.gen";
import {
  apiClient,
  apiData,
  apiNullableData,
  collectPages,
  maxPageSize,
  request,
  useDomainCommand,
} from "@bod/core";
import { queryOptions } from "@tanstack/react-query";

export const referenceQueries = {
  sources: (type: ReferencePreviewInput["source_type"]) =>
    queryOptions({
      queryKey: ["communication", "reference-sources", type],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(
          async (offset, limit) => {
            const page = await apiData(
              await referenceSourcesApiV1CommunicationReferencesSourcesGet({
                client: apiClient,
                signal,
                query: { source_type: type, offset, limit },
              }),
            );
            return page.sources.map((row) => row.source_id);
          },
          signal,
          { pageSize: maxPageSize(referenceSourcesQuery) },
        ),
    }),
  destinations: (type: ReferencePreviewInput["source_type"], id: string) =>
    queryOptions({
      queryKey: ["communication", "reference-destinations", type, id],
      gcTime: 0,
      queryFn: ({ signal }) =>
        collectPages(async (offset, limit) => {
          const page = apiData(
            await referenceDestinationsApiV1CommunicationReferencesDestinationsGet({
              client: apiClient,
              signal,
              query: { source_type: type, source_id: id, offset, limit },
            }),
          );
          return page.conversations;
        }, signal),
    }),
  source: (type: ReferencePreviewInput["source_type"], id: string) =>
    queryOptions({
      queryKey: ["communication", "reference-source", type, id],
      gcTime: 0,
      retry: false,
      queryFn: async ({ signal }) =>
        apiData(
          await referenceSourceApiV1CommunicationReferencesSourcesSourceTypeSourceIdGet({
            client: apiClient,
            signal,
            path: { source_type: type, source_id: id },
          }),
        ),
    }),
  announcement: (body: AssignmentPostPreview) =>
    queryOptions({
      queryKey: ["communication", "assignment-post-preview", body],
      staleTime: 0,
      gcTime: 0,
      queryFn: async ({ signal }) =>
        apiData(
          await previewAssignmentPostApiV1CommunicationSystemPostsAssignmentPublishedPreviewPost({
            client: apiClient,
            signal,
            body,
          }),
        ),
    }),
  preview: (body: ReferencePreviewInput) =>
    queryOptions({
      queryKey: ["communication", "reference-preview", body],
      staleTime: 0,
      enabled: !!body.conversation_id && !!body.source_id,
      gcTime: 0,
      queryFn: ({ signal }) =>
        request<ReferencePreviewRead>("POST", "/api/v1/communication/references/preview", {
          signal,
          body,
        }),
    }),
  system: (id: string) =>
    queryOptions({
      queryKey: ["communication", "system-reference", id],
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const result =
          await readSystemReferenceApiV1CommunicationSystemPostsMessagesMessageIdReferenceGet({
            client: apiClient,
            signal,
            path: { message_id: id },
          });
        return apiNullableData(result);
      },
    }),
};

export function useReferenceActions() {
  const command = useDomainCommand("communication");
  return {
    share: async (body: Omit<ReferenceCreate, "command_id">) =>
      (await command.mutateAsync({
        path: "/api/v1/communication/references",
        body,
      })) as ReferenceReceipt,
    announce: async (body: Omit<PublishAssignmentPost, "command_id">) =>
      (await command.mutateAsync({
        path: "/api/v1/communication/system-posts/assignment-published",
        body,
      })) as SystemPostRead,
  };
}

export function usePublishNotice() {
  const command = useDomainCommand("communication");
  return {
    preview: (
      body: Announcement | LessonNotice,
      signal: AbortSignal,
    ): Promise<AnnouncementPlan | LessonNoticePlan> =>
      "change_id" in body
        ? request<LessonNoticePlan>("POST", "/api/v1/communication/lesson-notices/preview", {
            body,
            signal,
          })
        : request<AnnouncementPlan>("POST", "/api/v1/communication/announcements/preview", {
            body,
            signal,
          }),
    publish: (selection: Announcement | LessonNotice, expected_revision: string) =>
      "change_id" in selection
        ? command.mutateAsync({
            path: "/api/v1/communication/lesson-notices/confirm",
            body: { selection, expected_revision },
          })
        : command.mutateAsync({
            path: "/api/v1/communication/announcements/confirm",
            body: { selection, expected_revision },
          }),
  };
}
