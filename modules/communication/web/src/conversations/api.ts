import type {
  ChangeMember,
  ConversationView,
  MemberRead,
  MessageView,
  NewConversation,
} from "@bod/api-client";

import {
  collectPages,
  request,
  useAuthUser,
  useCollectionSeries,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { useInfiniteQuery, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import { conversationPageSize, memberPageSize, messagePageSize } from "../messages/limits";
import { useCommunicationLive } from "../realtime/components/CommunicationUpdates";

const conversationsPath = "/api/v1/communication/conversations";

export function conversationTitle(item: ConversationView, userId?: string) {
  return (
    item.display_title ||
    item.title ||
    item.participants
      ?.filter((person) => person.id !== userId)
      .map((person) => person.name)
      .join(", ")
  );
}

export function useRecentConversations(enabled: boolean) {
  return useCollectionSeries<ConversationView>("communication", conversationsPath, {}, enabled);
}

export function useConversationTitles(enabled: boolean) {
  const client = useQueryClient();
  const user = useAuthUser();
  const recent = useRecentConversations(enabled);
  const titles = new Map(recent.data?.map((row) => [row.id, conversationTitle(row, user?.id)]));
  return (id: string) => {
    if (!enabled) return;
    const known = client.getQueryData<ConversationView>(["communication", "conversation", id]);
    return titles.get(id) || (known && conversationTitle(known, user?.id));
  };
}

export function useConversations(q = "", unreadOnly = false) {
  const live = useCommunicationLive();
  const path = conversationsPath;
  const filters = { scope: "chats", ...(q ? { q } : {}) };
  const list = useCollectionSeries<ConversationView>(
    "communication",
    path,
    filters,
    !unreadOnly,
    live ? undefined : 15_000,
  );
  const unread = useQuery({
    queryKey: ["communication", path, { ...filters, unreadOnly: true }],
    enabled: unreadOnly,
    refetchInterval: live ? false : 15000,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const all = await collectPages(
        (offset, limit) =>
          request<ConversationView[]>("GET", path, {
            signal,
            query: { ...filters, offset, limit },
          }),
        signal,
        { pageSize: conversationPageSize },
      );
      return all.filter((row) => (row.unread_count ?? 0) > 0);
    },
  });
  return unreadOnly ? { ...unread, continuation: undefined } : list;
}

export function useConversationsById(ids: string[], scope: "all" | "chats" | "channels" = "all") {
  const live = useCommunicationLive();
  return useQuery({
    queryKey: ["communication", "conversations-by-id", ids, scope],
    refetchInterval: live ? false : 30000,
    enabled: ids.length > 0,
    staleTime: 30000,
    queryFn: async ({ signal }) => {
      const result: ConversationView[] = [];
      const missing = new Set(ids);
      for (let offset = 0; missing.size; offset += conversationPageSize) {
        const page = await request<ConversationView[]>(
          "GET",
          "/api/v1/communication/conversations",
          { signal, query: { scope, offset, limit: conversationPageSize } },
        );
        for (const item of page) if (missing.delete(item.id)) result.push(item);
        if (page.length < conversationPageSize) break;
      }
      return result;
    },
  });
}

export function useConversation(id: string, enabled: boolean) {
  const live = useCommunicationLive();
  return useQuery({
    refetchInterval: live ? false : 15000,
    queryKey: ["communication", "conversation", id],
    enabled,
    queryFn: async ({ signal }) => {
      for (let offset = 0; ; offset += conversationPageSize) {
        const page = await request<ConversationView[]>(
          "GET",
          "/api/v1/communication/conversations",
          { signal, query: { offset, limit: conversationPageSize } },
        );
        const found = page.find((conversation) => conversation.id === id);
        if (found) return found;
        if (page.length < conversationPageSize) return null;
      }
    },
  });
}

export const useMembers = (id: string, enabled = true) =>
  useCollectionSeries<MemberRead>(
    "communication",
    `/api/v1/communication/conversations/${id}/members`,
    {},
    enabled,
  );

export function useConversationDirectory(conversations: ConversationView[] | undefined) {
  const unnamed =
    conversations?.filter(
      (conversation) =>
        !conversation.title && !conversation.display_title && !conversation.participants?.length,
    ) ?? [];
  const members = useQueries({
    queries: unnamed.map((conversation) => {
      const path = `/api/v1/communication/conversations/${conversation.id}/members`;
      return {
        queryKey: ["communication", path, {}, 0],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          request<MemberRead[]>("GET", path, {
            signal,
            query: { offset: 0, limit: memberPageSize },
          }),
      };
    }),
  });
  return new Map(unnamed.map((conversation, index) => [conversation.id, members[index]]));
}

export function useMessages(id: string, threadId = "", pinnedOnly = false, enabled = true) {
  const live = useCommunicationLive();
  const { t } = useTranslation("communication");
  return useInfiniteQuery({
    queryKey: ["communication", "messages", id, threadId, pinnedOnly],
    enabled,
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ signal, pageParam }) => {
      const rows = await request<MessageView[]>(
        "GET",
        `/api/v1/communication/conversations/${id}/messages`,
        {
          signal,
          query: {
            limit: messagePageSize,
            ...(pageParam ? { before_sequence: pageParam } : {}),
            ...(threadId ? { thread_message_id: threadId } : {}),
            ...(pinnedOnly ? { pinned_only: "true" } : {}),
          },
        },
      );
      if (
        rows.some(
          (row) =>
            row.conversation_id !== id || (threadId && (row.thread_root_id || row.id) !== threadId),
        )
      )
        throw new Error(t(threadId ? "workspace.wrongThread" : "workspace.wrongContext"));
      return rows;
    },
    getNextPageParam: (last) =>
      last.length >= messagePageSize ? Math.min(...last.map((m) => m.sequence)) : undefined,
    refetchInterval: live ? false : 15_000,
  });
}

export function useConversationActions() {
  const command = useDomainCommand("communication");
  return {
    ...command,
    create: (body: Omit<NewConversation, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/communication/conversations", body }),
    member: (id: string, body: Omit<ChangeMember, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/conversations/${id}/members`, body }),
  };
}
