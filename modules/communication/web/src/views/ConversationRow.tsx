import type { ConversationView } from "@bod/api-client";

import {
  Avatar,
  ErrorState,
  SelectionButton,
  Skeleton,
  useAuthUser,
  useTranslation,
} from "@bod/core";

export function ConversationRow({
  conversation,
  onOpen,
  selected,
  title,
  pending,
  error,
  onRetry,
}: {
  conversation: ConversationView;
  onOpen: () => void;
  selected: boolean;
  title: string | undefined;
  pending: boolean;
  error?: unknown;
  onRetry: () => void;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  return (
    <li>
      <SelectionButton
        selected={selected}
        onClick={onOpen}
        contentClassName="communication-conversation"
      >
        <Avatar
          src={
            conversation.participants?.find((person) => person.id !== user?.id && person.avatar_url)
              ?.avatar_url
          }
          name={title ?? t("conversation")}
        />
        <span className="communication-conversation-copy">
          <strong>{title || (pending ? <Skeleton /> : t("conversation"))}</strong>
          {conversation.last_message && (
            <small>
              {conversation.last_message.deleted_at
                ? t("removedMessage")
                : conversation.last_message.body}
            </small>
          )}
          <small>
            {(conversation.unread_count ?? 0) > 0
              ? t("unread", { count: conversation.unread_count ?? 0 })
              : t(conversation.kind === "direct" ? "direct" : "groupChat")}
          </small>
        </span>
      </SelectionButton>
      {!!error && <ErrorState error={error} onRetry={onRetry} />}
    </li>
  );
}
