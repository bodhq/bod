import type {
  EditMessage,
  HideMessage,
  MessageContextRead,
  MessageHistoryRead,
  MessageSearchResult,
  MessageView,
  RevisionCommand,
  SavedMessageRead,
  SetMarker,
  SetReaction,
} from "@bod/api-client";

import {
  addDays,
  type DateRangeValue,
  request,
  schoolInstant,
  useCollectionSeries,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { type QueryKey, useInfiniteQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { contextPageSize, savedPageSize, searchPageSize } from "./limits";

type ContextCursor = { before_sequence: number } | { after_sequence: number };
type ContextPage = Pick<MessageContextRead, "messages" | "has_more_before" | "has_more_after">;

export function messageConversation(key: QueryKey) {
  if (key[0] !== "communication") return undefined;
  if (key[1] === "messages") return String(key[2]);
  if (key[1] === "message-context" || key[1] === "thread-root" || key[1] === "thread-settings")
    return String(key[3]);
  return undefined;
}

export const messageApi = {
  get: (id: string, signal?: AbortSignal) =>
    request<MessageView>("GET", `/api/v1/communication/messages/${id}`, { signal }),
  context: (id: string, signal?: AbortSignal) =>
    request<MessageContextRead>("GET", `/api/v1/communication/messages/${id}/context`, { signal }),
  contextPage: async (
    id: string,
    cursor: ContextCursor,
    signal: AbortSignal,
  ): Promise<ContextPage> => {
    const earlier = "before_sequence" in cursor;
    const rows = await request<MessageView[]>(
      "GET",
      `/api/v1/communication/conversations/${id}/messages`,
      {
        signal,
        query: { ...cursor, limit: contextPageSize + 1 },
      },
    );
    const page = rows.slice(0, contextPageSize);
    return {
      messages: earlier ? page.reverse() : page,
      has_more_before: !earlier || rows.length > contextPageSize,
      has_more_after: earlier || rows.length > contextPageSize,
    };
  },
  search: ({
    q = "",
    conversationId,
    authorId,
    hasAttachments,
    dates,
    offset = 0,
    signal,
  }: {
    q?: string;
    conversationId?: string;
    authorId?: string;
    hasAttachments?: boolean;
    dates?: DateRangeValue;
    offset?: number;
    signal?: AbortSignal;
  }) =>
    request<MessageSearchResult[]>("GET", "/api/v1/communication/search/messages", {
      signal,
      query: {
        q,
        offset,
        limit: searchPageSize,
        ...(conversationId ? { conversation_id: conversationId } : {}),
        ...(hasAttachments !== undefined ? { has_attachments: String(hasAttachments) } : {}),
        ...(dates?.from ? { date_from: schoolInstant(`${dates.from}T00:00`) } : {}),
        ...(dates?.to ? { date_to: schoolInstant(`${addDays(dates.to, 1)}T00:00`) } : {}),
        ...(authorId ? { author_id: authorId } : {}),
      },
    }),
};

export function useMessageContext(id: string, focusId: string) {
  const { t } = useTranslation("communication");
  return useInfiniteQuery({
    queryKey: ["communication", "message-context", focusId, id],
    enabled: !!focusId,
    initialPageParam: undefined as ContextCursor | undefined,
    queryFn: async ({ pageParam, signal }): Promise<ContextPage> => {
      const checked = (page: ContextPage) => {
        if (page.messages.some((row) => row.conversation_id !== id))
          throw new Error(t("workspace.wrongContext"));
        return page;
      };
      if (pageParam) return checked(await messageApi.contextPage(id, pageParam, signal));
      const result = await messageApi.context(focusId, signal);
      if (
        result.conversation_id !== id ||
        result.message_id !== focusId ||
        !result.messages.some((row) => row.id === focusId)
      )
        throw new Error(t("workspace.wrongContext"));
      return checked(result);
    },
    getPreviousPageParam: (page) =>
      page.has_more_before && page.messages[0]
        ? { before_sequence: page.messages[0].sequence }
        : undefined,
    getNextPageParam: (page) => {
      const last = page.messages.at(-1);
      return page.has_more_after && last ? { after_sequence: last.sequence } : undefined;
    },
  });
}

export function useSavedMessages(visible: number, searching: boolean) {
  const path = "/api/v1/communication/saved-messages";
  const limit = savedPageSize;
  const source = useInfiniteQuery({
    queryKey: ["communication", path, "pages"],
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      request<SavedMessageRead[]>("GET", path, { signal, query: { offset: pageParam, limit } }),
    getNextPageParam: (page, _, offset) => (page.length === limit ? offset + limit : undefined),
    gcTime: 0,
  });
  const data = source.data?.pages.flat();
  const { hasNextPage, fetchNextPage, isFetching, isError } = source;
  const loadMore = hasNextPage && (searching || (data?.length ?? 0) < visible);
  useEffect(() => {
    // endpoint nema filtr, dalsi stranky prohledavame az po zadani dotazu
    if (loadMore && !isFetching && !isError) void fetchNextPage();
  }, [loadMore, isFetching, isError, fetchNextPage]);
  return { ...source, data, loadMore };
}

export const useMessageHistory = (id: string, enabled: boolean) =>
  useCollectionSeries<MessageHistoryRead>(
    "communication",
    `/api/v1/communication/messages/${id}/history`,
    {},
    enabled,
  );

export function useMessageActions() {
  const command = useDomainCommand("communication");
  return {
    ...command,
    react: (message: MessageView, body: Omit<SetReaction, "command_id">) =>
      command.mutateAsync({
        path: `/api/v1/communication/messages/${message.id}/reaction`,
        body,
        refresh: (key) => messageConversation(key) === message.conversation_id,
      }),
    mark: (id: string, kind: "pin" | "save", body: Omit<SetMarker, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/messages/${id}/${kind}`, body }),
    edit: (id: string, body: Omit<EditMessage, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/messages/${id}/edit`, body }),
    remove: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/messages/${id}/remove`, body }),
    hide: (id: string, body: Omit<HideMessage, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/messages/${id}/hide`, body }),
  };
}
