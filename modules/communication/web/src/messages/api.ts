import type {
  EditMessage,
  MessageContextRead,
  MessageHistoryRead,
  MessageSearchResult,
  MessageView,
  RevisionCommand,
  SavedMessageRead,
  SetMarker,
  SetReaction,
} from "@bod/api-client";

import { request, useDomainCommand, usePagedCollection } from "@bod/core";

export const messageApi = {
  get: (id: string, signal?: AbortSignal) =>
    request<MessageView>("GET", `/api/v1/communication/messages/${id}`, { signal }),
  context: (id: string, signal?: AbortSignal) =>
    request<MessageContextRead>("GET", `/api/v1/communication/messages/${id}/context`, { signal }),
  search: (q: string, conversationId: string, offset: number, signal?: AbortSignal) =>
    request<MessageSearchResult[]>("GET", "/api/v1/communication/search/messages", {
      signal,
      query: {
        q,
        offset,
        limit: 50,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      },
    }),
};
export const useSavedMessages = (enabled: boolean) =>
  usePagedCollection<SavedMessageRead>(
    "communication",
    "/api/v1/communication/saved-messages",
    {},
    enabled,
  );
export const useMessageHistory = (id: string, enabled: boolean) =>
  usePagedCollection<MessageHistoryRead>(
    "communication",
    `/api/v1/communication/messages/${id}/history`,
    {},
    enabled,
  );
export function useMessageActions() {
  const command = useDomainCommand("communication");
  return {
    ...command,
    react: (id: string, body: Omit<SetReaction, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/messages/${id}/reaction`, body }),
    mark: (id: string, kind: "pin" | "save", body: Omit<SetMarker, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/messages/${id}/${kind}`, body }),
    edit: (id: string, body: Omit<EditMessage, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/messages/${id}/edit`, body }),
    remove: (id: string, body: Omit<RevisionCommand, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/communication/messages/${id}/remove`, body }),
  };
}
