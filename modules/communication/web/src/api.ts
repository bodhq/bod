import type {
  ChangeMember,
  ConversationView,
  MemberRead,
  MessageView,
  NewConversation,
  ReadMessages,
  SendMessage,
} from "@bod/api-client";

import { request, useDomainCommand, usePagedCollection } from "@bod/core";
import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
export const useConversations = (q = "") =>
  usePagedCollection<ConversationView>(
    "communication",
    "/api/v1/communication/conversations",
    q ? { q } : {},
    true,
    15_000,
  );
export function useConversation(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["communication", "conversation", id],
    enabled,
    queryFn: async ({ signal }) => {
      for (let offset = 0; ; offset += 100) {
        const page = await request<ConversationView[]>(
          "GET",
          "/api/v1/communication/conversations",
          { signal, query: { offset, limit: 100 } },
        );
        const found = page.find((conversation) => conversation.id === id);
        if (found) return found;
        if (page.length < 100) return null;
      }
    },
  });
}
export const useMembers = (id: string, enabled = true) =>
  usePagedCollection<MemberRead>(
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
          request<MemberRead[]>("GET", path, { signal, query: { offset: 0, limit: 50 } }),
      };
    }),
  });
  return new Map(unnamed.map((conversation, index) => [conversation.id, members[index]]));
}
export function useMessages(id: string, threadId = "", pinnedOnly = false, enabled = true) {
  return useInfiniteQuery({
    queryKey: ["communication", "messages", id, threadId, pinnedOnly],
    enabled,
    initialPageParam: undefined as number | undefined,
    queryFn: ({ signal, pageParam }) =>
      request<MessageView[]>("GET", `/api/v1/communication/conversations/${id}/messages`, {
        signal,
        query: {
          limit: 50,
          ...(pageParam ? { before_sequence: pageParam } : {}),
          ...(threadId ? { thread_message_id: threadId } : {}),
          ...(pinnedOnly ? { pinned_only: "true" } : {}),
        },
      }),
    getNextPageParam: (last) =>
      last.length === 50 ? Math.min(...last.map((m) => m.sequence)) : undefined,
    refetchInterval: 15_000,
  });
}
export function useConversationActions() {
  const command = useDomainCommand("communication");
  const read = useCallback(
    (id: string, body: Omit<ReadMessages, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/conversations/${id}/read`, body }),
    [command.mutateAsync],
  );
  return {
    ...command,
    create: (body: Omit<NewConversation, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/communication/conversations", body }),
    send: (id: string, body: Omit<SendMessage, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/conversations/${id}/messages`, body }),
    read,
    member: (id: string, body: Omit<ChangeMember, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/conversations/${id}/members`, body }),
  };
}
