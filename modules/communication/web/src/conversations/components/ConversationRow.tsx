import type { ConversationView } from "@bod/api-client";

import {
  ActionDropdown,
  Avatar,
  addDays,
  CountIndicator,
  contextSurface,
  dateLabel,
  ErrorState,
  MenuAction,
  NavigationButton,
  SelectionButton,
  Skeleton,
  schoolDay,
  Tooltip,
  timeLabel,
  today,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { Bell, BellOff, Hash, MoreHorizontal, Pin, PinOff } from "lucide-react";

import {
  useChatDraft,
  useChatPreferences,
  useChatSession,
} from "../../messages/components/ChatSession";
import { useOutbox } from "../../messages/components/Outbox";
import { eventLabel } from "../../references/event-label";
import { GroupMark } from "./GroupMark";

// pro kratky nahled vlakna, plny text otevri v konverzaci.
export function ConversationPreview({
  conversation,
  channel = false,
}: {
  conversation: ConversationView;
  channel?: boolean;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const { id, last_message: last } = conversation;
  const { draft } = useChatDraft(id);
  const delivery = useOutbox().pending[id];
  const event = eventLabel(last);
  const preview = last?.deleted_at
    ? t("removedMessage")
    : event
      ? [t(event), last?.event_context?.display_title].filter(Boolean).join(", ")
      : last?.body || (last?.has_attachments ? t("workspace.attachmentOnly") : "");
  const text = delivery
    ? t(delivery.error ? "chat.failed" : "chat.sending")
    : draft.body.trim() || draft.files.length || draft.records?.length || draft.reply
      ? t("workspace.draftPreview", {
          body:
            draft.body.trim() ||
            draft.records?.[0]?.title ||
            (draft.files.length ? t("chat.oneFile") : t("reply")),
        })
      : last?.sent_by === user?.id && preview
        ? t("chat.sentByYou", { body: preview })
        : conversation.kind === "group" && last?.sender_name && preview
          ? `${last.sender_name}: ${preview}`
          : preview || (channel && !last ? "" : t("startConversation"));
  return text ? <small>{text}</small> : null;
}

// pro cas u konverzace, zachovej lokalni format.
export function ConversationTime({ conversation }: { conversation: ConversationView }) {
  const { t } = useTranslation("communication");
  const activity = conversation.last_activity_at ?? conversation.last_message?.created_at;
  const day = activity && schoolDay(activity);
  const now = today();
  return activity ? (
    <Tooltip label={dateLabel(activity, true)}>
      <time dateTime={activity}>
        {day === now
          ? timeLabel(activity)
          : day === addDays(now, -1)
            ? t("chat.yesterdayLabel")
            : dateLabel(activity)}
      </time>
    </Tooltip>
  ) : null;
}

// pro jednu konverzaci v seznamu, pro nalezenou zpravu pouzij MessageResult.
export function ConversationRow({
  conversation,
  onOpen,
  selected,
  title,
  pending,
  error,
  onRetry,
  channel,
}: {
  conversation: ConversationView;
  onOpen: () => void;
  selected: boolean;
  title: string | undefined;
  pending: boolean;
  error?: unknown;
  onRetry: () => void;
  channel: boolean;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const { id, unread_count: unread = 0 } = conversation;
  const name = title || t("conversation");
  const { pinned, muted } = useChatPreferences(id);
  const session = useChatSession();
  return (
    <li {...contextSurface} data-chat-row="" data-unread={unread > 0 && !muted}>
      <SelectionButton
        data-pane-trigger=""
        variant="list"
        selected={selected}
        onClick={onOpen}
        contentClassName="communication-conversation"
      >
        <span className="communication-row-identity">
          {conversation.channel?.team_avatar_url ? (
            <Avatar
              name={conversation.channel.team_name}
              src={conversation.channel.team_avatar_url}
            />
          ) : conversation.kind === "direct" ? (
            <Avatar
              name={name}
              src={conversation.participants?.find((person) => person.id !== user?.id)?.avatar_url}
            />
          ) : channel ? (
            <span className="communication-group-icon">
              <Hash size={18} />
            </span>
          ) : (
            <GroupMark conversation={conversation} />
          )}
          <CountIndicator
            overlay
            compact
            count={unread}
            muted={muted}
            label={t("unread", { count: unread })}
          />
        </span>
        <span className="communication-conversation-copy">
          <span className="communication-conversation-heading">
            {pinned && <Pin size={14} aria-hidden="true" />}
            <strong>{pending && !title ? <Skeleton /> : name}</strong>
            {muted && <BellOff size={13} aria-label={t("chat.mutedChat")} />}
          </span>
          <span className="communication-last">
            <ConversationPreview conversation={conversation} channel={channel} />
            {(!channel || conversation.last_message) && (
              <ConversationTime conversation={conversation} />
            )}
          </span>
        </span>
      </SelectionButton>
      <span className="communication-row-menu">
        <ActionDropdown
          contextual
          lazy
          align="start"
          label={t("chat.chatActions", { name })}
          trigger={(props) => (
            <NavigationButton {...props} aria-label={t("chat.chatActions", { name })}>
              <MoreHorizontal size={17} />
            </NavigationButton>
          )}
        >
          {(close) => (
            <>
              <MenuAction
                aria-label={t(pinned ? "chat.unpinChat" : "chat.pinChat")}
                onClick={() => {
                  close();
                  session.toggle(id, "pinned");
                }}
              >
                {pinned ? <PinOff /> : <Pin />}
                {t(pinned ? "chat.unpinChat" : "chat.pinChat")}
              </MenuAction>
              <MenuAction
                aria-label={t(muted ? "chat.loudChat" : "chat.quietChat")}
                onClick={() => {
                  close();
                  session.toggle(id, "muted");
                }}
              >
                {muted ? <Bell /> : <BellOff />}
                {t(muted ? "chat.loudChat" : "chat.quietChat")}
              </MenuAction>
            </>
          )}
        </ActionDropdown>
      </span>
      {!!error && <ErrorState error={error} onRetry={onRetry} />}
    </li>
  );
}
