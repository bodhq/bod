import type { ReadMessages } from "@bod/api-client";

import { markReadApiV1CommunicationConversationsConversationIdReadPost } from "@bod/api-client/sdk.gen";
import { apiClient, apiData, ErrorState, NavigationButton, useTranslation } from "@bod/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, MessagesSquare } from "lucide-react";
import { useEffect, useRef } from "react";

import { useReadingFocus } from "../hooks/useReadingFocus";

export function ReadMarker({
  id,
  newest,
  channel,
  latest,
  visible,
  onUnreadThread,
}: {
  id: string;
  newest: number;
  channel: boolean;
  latest: number;
  visible: boolean;
  onUnreadThread?: () => void;
}) {
  const { t } = useTranslation("communication");
  const client = useQueryClient();
  const focused = useReadingFocus();
  const marked = useRef(0);
  const { mutate, isPending, isError, error, variables } = useMutation({
    retry: false,
    mutationFn: async (body: ReadMessages) =>
      apiData(
        await markReadApiV1CommunicationConversationsConversationIdReadPost({
          client: apiClient,
          path: { conversation_id: id },
          body,
        }),
      ),
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: ["communication", "/api/v1/communication/conversations"],
      });
      void client.invalidateQueries({ queryKey: ["communication", "conversation", id] });
      if (onUnreadThread)
        void client.invalidateQueries({ queryKey: ["communication", "messages", id] });
    },
  });
  useEffect(() => {
    if (
      onUnreadThread ||
      !visible ||
      !newest ||
      !focused ||
      marked.current >= newest ||
      isPending ||
      isError
    )
      return;
    marked.current = newest;
    mutate({ command_id: crypto.randomUUID(), through_sequence: newest, roots_only: channel });
  }, [visible, focused, newest, mutate, isPending, isError, onUnreadThread, channel]);
  if (visible && onUnreadThread && !isError)
    return (
      <div className="communication-unread-actions">
        <NavigationButton size="default" aria-label={t("unreadThread")} onClick={onUnreadThread}>
          <MessagesSquare size={16} />
          {t("unreadThread")}
        </NavigationButton>
        <NavigationButton
          disabled={isPending || !latest}
          aria-label={t("markChannelRead")}
          title={t("markChannelRead")}
          onClick={() =>
            mutate({ command_id: crypto.randomUUID(), through_sequence: latest, roots_only: false })
          }
        >
          <CheckCheck size={18} />
        </NavigationButton>
      </div>
    );
  return isError && visible ? (
    <ErrorState error={error} onRetry={() => variables && mutate(variables)} />
  ) : null;
}
