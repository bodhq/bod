import type { MessageView } from "@bod/api-client";

import {
  AttachmentButton,
  Avatar,
  dateLabel,
  ErrorState,
  FormActions,
  NavigationButton,
  schoolDay,
  Textarea,
  timeLabel,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { MessageSquare, Pin } from "lucide-react";
import { useState } from "react";

import { useMessageActions } from "../messages/api";
import { MessageTools } from "../messages/MessageTools";

export function MessageItem({
  message,
  previous,
  author,
  avatar,
  own,
  canWrite = true,
  canPin = false,
  onReply,
  onThread,
  mentions = {},
}: {
  message: MessageView;
  previous?: MessageView;
  author: string;
  avatar?: string | null;
  own: boolean;
  canWrite?: boolean;
  canPin?: boolean;
  onReply?: (message: MessageView) => void;
  onThread?: (message: MessageView) => void;
  mentions?: Record<string, string>;
}) {
  const { t } = useTranslation("communication");
  const actions = useMessageActions();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(message.body);
  useUnsavedChanges(editing && body !== message.body);
  const day = schoolDay(message.created_at);
  const newDay = !previous || schoolDay(previous.created_at) !== day;
  const compact =
    !newDay &&
    previous?.sent_by === message.sent_by &&
    Date.parse(message.created_at) - Date.parse(previous.created_at) < 300000;
  const occurrences = new Map<string, number>();
  const content = (message.content ?? []).map((part) => {
    const signature = JSON.stringify(part);
    const occurrence = occurrences.get(signature) ?? 0;
    occurrences.set(signature, occurrence + 1);
    return { ...part, key: `${signature}:${occurrence}` };
  });
  return (
    <li id={`message-${message.id}`}>
      {newDay && <p className="communication-day">{dateLabel(day)}</p>}
      <article className="communication-message" data-own={own} data-compact={compact}>
        <span className="communication-message-avatar">
          {!compact && <Avatar name={author} src={avatar} />}
        </span>
        <div className="communication-message-copy">
          <header>
            {!compact && <strong>{author}</strong>}
            <time dateTime={message.created_at} title={dateLabel(message.created_at, true)}>
              {timeLabel(message.created_at)}
            </time>
            {message.updated_at && !message.deleted_at && <small>{t("editedMessage")}</small>}
            {message.pinned && (
              <span title={t("pinnedMessage")}>
                <Pin size={14} aria-label={t("pinnedMessage")} />
              </span>
            )}
            <MessageTools
              message={message}
              own={own}
              canWrite={canWrite}
              canPin={canPin}
              onReply={() => onReply?.(message)}
              onEdit={() => {
                setBody(message.body);
                setEditing(true);
              }}
            />
          </header>
          {message.reply_to_id && (
            <p className="communication-reply-label">{t("replyInConversation")}</p>
          )}
          {editing ? (
            <form
              className="ui-stack"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!body.trim() || !message.revision || actions.isPending) return;
                try {
                  await actions.edit(message.id, { body, expected_revision: message.revision });
                  setEditing(false);
                } catch {
                  /* chybu zobrazuje stav prikazu */
                }
              }}
            >
              <Textarea
                label={t("editMessage")}
                value={body}
                maxLength={20000}
                onChange={(event) => setBody(event.target.value)}
                disabled={actions.isPending}
              />
              {actions.isError && <ErrorState error={actions.error} />}
              <FormActions
                onCancel={() => setEditing(false)}
                dirty={body !== message.body}
                pending={actions.isPending}
                disabled={!body.trim()}
                submitLabel={t("saveEdit")}
              />
            </form>
          ) : (
            <p>
              {message.deleted_at
                ? t("removedMessage")
                : message.content?.length
                  ? content.map((part) =>
                      part.type === "mention" ? (
                        <strong key={part.key}>
                          {"@"}
                          {mentions[part.user_id ?? ""] ?? t("unknownPerson")}
                        </strong>
                      ) : (
                        part.text
                      ),
                    )
                  : message.body}
            </p>
          )}
          {!message.deleted_at && (
            <>
              {!!message.attachment_ids?.length && (
                <AttachmentButton
                  sourceType="messages"
                  sourceId={message.id}
                  sourceLabel={t("messageAttachments", { name: author })}
                  editable={own && canWrite}
                />
              )}
              {!!message.reactions?.length && (
                <div className="page-actions">
                  {message.reactions.map((reaction) => (
                    <NavigationButton
                      key={reaction.emoji}
                      size="default"
                      aria-label={t("reactWith", { emoji: reaction.emoji })}
                      aria-pressed={reaction.mine}
                      disabled={!canWrite || actions.isPending}
                      onClick={() => {
                        void actions
                          .react(message.id, { emoji: reaction.emoji, active: !reaction.mine })
                          .catch(() => {});
                      }}
                    >
                      {reaction.emoji} {reaction.count}
                    </NavigationButton>
                  ))}
                </div>
              )}
              {!!message.thread_reply_count && onThread && (
                <NavigationButton
                  size="default"
                  aria-label={t("threadReplies", { count: message.thread_reply_count })}
                  onClick={() => onThread(message)}
                >
                  <MessageSquare size={16} />
                  {t("threadReplies", { count: message.thread_reply_count })}
                </NavigationButton>
              )}
            </>
          )}
          {actions.isError && !editing && <ErrorState error={actions.error} />}
        </div>
      </article>
    </li>
  );
}
