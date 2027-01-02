import type {
  AttachmentRequest,
  ChannelWork,
  GroupMention,
  PendingPage,
  SharedItem,
  SharedPage,
} from "@bod/api-client";

import {
  previewAttachmentsApiV1CommunicationConversationsConversationIdMessagesPreviewPost,
  previewGroupMentionsApiV1CommunicationConversationsConversationIdMentionsPreviewPost,
} from "@bod/api-client/sdk.gen";
import { zPendingAnnouncementsApiV1CommunicationAnnouncementsPendingGetQuery as pendingQuery } from "@bod/api-client/zod.gen";
import { apiClient, apiData, i18n, request } from "@bod/core";
import { queryOptions, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { recipientPageSize } from "./limits";

const base = "/api/v1/communication";

export function usePendingNotices(enabled: boolean) {
  return useInfiniteQuery({
    enabled,
    queryKey: ["communication", "pending-notices"],
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ signal, pageParam }) => {
      // An int64 cursor may have been rounded while decoding JSON. Never send it back.
      if (!pendingQuery.shape.before_sequence.safeParse(pageParam).success) {
        throw new Error(i18n.t("pagination.failed"));
      }
      return request<PendingPage>("GET", `${base}/announcements/pending`, {
        signal,
        query: {
          limit: pendingQuery.shape.limit.parse(undefined),
          ...(pageParam == null ? {} : { before_sequence: pageParam }),
        },
      });
    },
    getNextPageParam: (page) => page.next_before_sequence ?? undefined,
  });
}

export function useAcknowledge(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      request<Record<string, string>>("PUT", `${base}/messages/${id}/acknowledgement`),
    onSuccess: () => client.invalidateQueries({ queryKey: ["communication"] }),
  });
}

export const acknowledgements = (id: string) =>
  queryOptions({
    queryKey: ["communication", "acknowledgements", id],
    gcTime: 0,
    queryFn: ({ signal }) =>
      request<Record<string, string | null>>("GET", `${base}/messages/${id}/acknowledgements`, {
        signal,
      }),
  });

export const channelWork = (id: string) =>
  queryOptions({
    queryKey: ["communication", "channel-work", id],
    queryFn: ({ signal }) =>
      request<ChannelWork[]>("GET", `${base}/channels/${id}/work`, { signal }),
  });

export function useSharedItems(id: string, kind: SharedItem["kind"] | "", q: string) {
  return useInfiniteQuery({
    queryKey: ["communication", "shared", id, kind, q],
    gcTime: 0,
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      request<SharedPage>("GET", `${base}/conversations/${id}/shared`, {
        signal,
        query: { offset: pageParam, limit: 30, q, ...(kind ? { kind } : {}) },
      }),
    getNextPageParam: (page) => page.next_offset ?? undefined,
  });
}

export async function previewMessageAttachments(
  conversation: string,
  body: AttachmentRequest,
  signal?: AbortSignal,
) {
  return apiData(
    await previewAttachmentsApiV1CommunicationConversationsConversationIdMessagesPreviewPost({
      client: apiClient,
      path: { conversation_id: conversation },
      body,
      signal,
    }),
  );
}

export const groupAudience = (conversation: string, groups: GroupMention[]) =>
  queryOptions({
    queryKey: ["communication", "group-mention", conversation, groups],
    enabled: groups.length > 0,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { addressable, audience_revision } = apiData(
        await previewGroupMentionsApiV1CommunicationConversationsConversationIdMentionsPreviewPost({
          client: apiClient,
          signal,
          path: { conversation_id: conversation },
          body: groups,
        }),
      );
      if (
        typeof addressable !== "number" ||
        typeof audience_revision !== "string" ||
        !audience_revision
      )
        throw new Error(i18n.t("errors.noData"));
      return { count: addressable, revision: audience_revision };
    },
  });

export function usePersonalThreads(scope: string) {
  return useInfiniteQuery({
    queryKey: ["communication", "personal-threads", scope],
    gcTime: 0,
    initialPageParam: undefined as number | undefined,
    queryFn: ({ signal, pageParam }) =>
      request<import("@bod/api-client").ThreadPage>("GET", `${base}/threads`, {
        signal,
        query: { scope, limit: 30, ...(pageParam ? { before: pageParam } : {}) },
      }),
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

export function useReceiptPages(id: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ["communication", "recipient-pages", id],
    enabled,
    gcTime: 0,
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      request<import("@bod/api-client").BodCommunicationChannelWorkRecipientPage>(
        "GET",
        `${base}/messages/${id}/acknowledgements/recipients`,
        { signal, query: { offset: pageParam, limit: recipientPageSize } },
      ),
    getNextPageParam: (page, _, offset) =>
      page.items.length && offset + page.items.length < page.total
        ? offset + page.items.length
        : undefined,
  });
}
