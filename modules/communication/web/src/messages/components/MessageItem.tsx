import type { MessageView } from "@bod/api-client";
import type { Draft } from "./ChatSession";

import {
  addDays,
  CountIndicator,
  contextSurface,
  dateLabel,
  ErrorState,
  FormActions,
  InlineText,
  MessageBubble,
  NavigationButton,
  RecordAttachments,
  SelectionButton,
  schoolDay,
  Textarea,
  Tooltip,
  timeLabel,
  today,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { Check, MessageSquare, Pin, Reply } from "lucide-react";
import {
  memo,
  type ReactNode,
  type RefObject,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";

import { PersonCard } from "../../people/components/PersonCard";
import { MessageReference } from "../../references/components/ReferenceCards";
import { useMessageActions } from "../api";
import { standaloneEmojiCount } from "../emoji";
import { useSwipeReply } from "../hooks/useSwipeReply";
import { editLimits } from "../limits";
import { asContent, changeText, messageDraft, type People } from "../mentions";
import { MessageAcknowledgement } from "./Announcements";
import { MessageReactions, useMessageReactions } from "./MessageReactions";
import { MessageTools } from "./MessageTools";
import { ReplyPreview } from "./ReplyPreview";

function MessageText({ draft, people }: { draft: Draft; people: People }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const { id, start, end } of draft.mentions) {
    if (cursor < start)
      parts.push(<InlineText key={cursor}>{draft.body.slice(cursor, start)}</InlineText>);
    const person = id && people.get(id);
    const label = draft.body.slice(start, end);
    parts.push(
      person ? (
        <PersonCard
          key={start}
          trigger="mention"
          mentionText={label}
          person={{
            id,
            name: person.name,
            avatarUrl: person.avatar_url,
            username: person.username,
            canStartDm: person.can_start_dm,
          }}
        />
      ) : (
        label
      ),
    );
    cursor = end;
  }
  if (cursor < draft.body.length)
    parts.push(<InlineText key={cursor}>{draft.body.slice(cursor)}</InlineText>);
  return <>{parts}</>;
}

function joinsPrevious(
  current: MessageView | undefined,
  previous: MessageView | undefined,
  boundary: string | null | undefined,
  root: string,
) {
  return !!(
    current &&
    previous &&
    current.id !== boundary &&
    previous.id !== root &&
    current.kind === previous.kind &&
    current.sent_by === previous.sent_by &&
    !current.deleted_at &&
    !previous.deleted_at &&
    schoolDay(previous.created_at) === schoolDay(current.created_at) &&
    Date.parse(current.created_at) - Date.parse(previous.created_at) < 3 * 60_000
  );
}

export const MessageItem = memo(function MessageItem({
  message,
  previous,
  next,
  author,
  avatar,
  own,
  direct = false,
  canWrite = true,
  canPin = false,
  canModerate = false,
  onReply,
  onThread,
  threadOpen,
  onRelated,
  replyInChat = false,
  people,
  repliedTo,
  replyAuthor,
  onOpenOriginal,
  threadRootId = "",
  messageIdPrefix = "message-",
  unreadBoundary,
  sent = false,
  editLast,
  composer,
}: {
  message: MessageView;
  previous?: MessageView;
  next?: MessageView;
  author?: string;
  avatar?: string | null;
  own: boolean;
  direct?: boolean;
  canWrite?: boolean;
  canPin?: boolean;
  canModerate?: boolean;
  onReply?: (message: MessageView) => void;
  threadOpen?: boolean;
  onThread?: (message: MessageView, trigger?: HTMLElement) => void;
  onRelated?: (message: MessageView) => void;
  replyInChat?: boolean;
  people: People;
  repliedTo?: MessageView;
  replyAuthor?: string;
  onOpenOriginal?: (id: string) => void;
  threadRootId?: string;
  messageIdPrefix?: string;
  unreadBoundary?: string | null;
  sent?: boolean;
  editLast?: RefObject<(() => void) | null>;
  composer?: RefObject<HTMLTextAreaElement | null>;
}) {
  const { t } = useTranslation("communication");
  const authorName = author ?? t("unknownPerson");
  const actions = useMessageActions();
  const reactions = useMessageReactions(message, actions);
  const source = useMemo(
    () => messageDraft(message, people, t("unknownPerson"), t("groupMention")),
    [message, people, t],
  );
  const [edit, setEdit] = useState<{
    messageId: string;
    draft: Draft;
    original: string;
    revision: MessageView["revision"];
  } | null>(null);
  const editable = own && canWrite && !message.deleted_at && !!message.revision;
  // Keep the original revision for conflict detection, but never transfer a draft to another message.
  if (edit && (!editable || edit.messageId !== message.id)) setEdit(null);
  function beginEdit() {
    if (!editable || edit) return;
    const ids = message.mention_user_ids ?? [];
    setEdit({
      messageId: message.id,
      revision: message.revision,
      original: source.body,
      draft: {
        ...source,
        mentions: source.mentions.filter((part) => part.group || ids.includes(part.id)),
      },
    });
  }
  useImperativeHandle(editLast, () => beginEdit);
  function closeEditor() {
    setEdit(null);
    composer?.current?.focus({ preventScroll: true });
  }
  const editing = !!edit;
  const respond = onThread ?? onReply;
  const swipe = useSwipeReply(
    canWrite && !editing && !message.deleted_at && respond ? () => respond(message) : undefined,
  );
  const dirty = !!edit && edit.draft.body !== edit.original;
  const content = edit ? asContent(edit.draft).content : [];
  useUnsavedChanges(dirty);
  const day = schoolDay(message.created_at);
  const newDay = !previous || schoolDay(previous.created_at) !== day;
  const chat = !threadRootId && !onThread && (!message.kind || message.kind === "user");
  const emojiCount =
    chat &&
    !editing &&
    !message.deleted_at &&
    !message.reply_to_id &&
    !message.attachment_ids?.length &&
    !message.attachments?.length &&
    !message.mention_all &&
    !source.mentions.length
      ? standaloneEmojiCount(source.body)
      : 0;
  const unread = message.id === unreadBoundary;
  const compact = chat && joinsPrevious(message, previous, unreadBoundary, threadRootId);
  const continued = chat && joinsPrevious(next, message, unreadBoundary, threadRootId);
  const hideIdentity =
    chat &&
    (direct || own ? continued : compact) &&
    !sent &&
    !message.updated_at &&
    !message.pinned;
  const hasDiscussion = !!message.thread_reply_count || !!message.thread_root_id;
  const threadLabel = message.thread_root_id
    ? t("openThread")
    : message.thread_reply_count
      ? t("threadReplies", { count: message.thread_reply_count })
      : t("startThread");
  const lastReply = message.thread_last_activity;
  const lastReplyLabel = lastReply
    ? t("chat.lastReply", { date: dateLabel(lastReply, true) })
    : undefined;
  const tools = (
    <MessageTools
      key={`${message.id}:${own}:${canModerate}:${canWrite}:${!!message.deleted_at}`}
      message={message}
      actions={actions}
      reactions={reactions}
      own={own}
      canWrite={canWrite}
      canPin={canPin}
      canModerate={canModerate}
      onReply={onReply && (() => onReply(message))}
      replyInChat={replyInChat}
      onRelated={onRelated && hasDiscussion ? () => onRelated(message) : undefined}
      onEdit={beginEdit}
    />
  );
  return (
    <li
      id={`${messageIdPrefix}${message.id}`}
      data-message={message.id}
      data-thread-open={threadOpen || undefined}
      tabIndex={-1}
    >
      {newDay && !(threadRootId === message.id && day === today()) && (
        <p className="communication-day">
          {day === today()
            ? t("chat.todayLabel")
            : day === addDays(today(), -1)
              ? t("chat.yesterdayLabel")
              : dateLabel(day)}
        </p>
      )}
      {unread && <p className="communication-day communication-unread">{t("chat.newSince")}</p>}
      <article
        {...(!editing ? contextSurface : {})}
        {...swipe}
        className="communication-message"
        data-chat={chat}
        data-direct={(chat && direct) || undefined}
        data-own={own}
        data-compact={compact}
        data-deleted={!!message.deleted_at}
        data-editing={editing}
      >
        {!!swipe.onTouchStart && (
          <span className="communication-swipe-hint" aria-hidden="true">
            <Reply size={18} />
          </span>
        )}
        <div className="communication-message-avatar">
          {!compact && author && !(chat && (direct || own)) && (
            <PersonCard
              person={{
                id: message.sent_by,
                name: author,
                avatarUrl: avatar,
                username: people.get(message.sent_by)?.username,
                canStartDm: people.get(message.sent_by)?.can_start_dm,
              }}
              trigger="avatar"
            />
          )}
        </div>
        <div className="communication-message-copy">
          {!chat && tools}
          <Tooltip label={dateLabel(message.created_at, true)} disabled={!compact}>
            <div className="communication-message-content">
              <header className={hideIdentity ? "sr-only" : undefined}>
                <div className="communication-message-identity">
                  <strong className={compact || (chat && (direct || own)) ? "sr-only" : undefined}>
                    {authorName}
                  </strong>
                  <Tooltip label={dateLabel(message.created_at, true)} disabled={compact}>
                    <time dateTime={message.created_at}>{timeLabel(message.created_at)}</time>
                  </Tooltip>
                  {message.updated_at && !message.deleted_at && <small>{t("editedMessage")}</small>}
                  {sent && !message.deleted_at && !editing && (
                    <Tooltip label={t("chat.sent")}>
                      <span className="communication-sent">
                        <Check size={14} aria-label={t("chat.sent")} />
                      </span>
                    </Tooltip>
                  )}
                  {message.pinned && (
                    <Tooltip label={t("pinnedMessage")}>
                      <span>
                        <Pin size={14} aria-label={t("pinnedMessage")} />
                      </span>
                    </Tooltip>
                  )}
                </div>
              </header>
              <MessageBubble
                own={own}
                fullWidth={!!message.attachment_ids?.length}
                joinedBefore={compact}
                joinedAfter={continued}
                actions={chat && tools}
                emojiCount={emojiCount}
                variant={chat && !editing ? "bubble" : "plain"}
              >
                {message.reply_to_id && message.reply_to_id !== threadRootId && (
                  <SelectionButton
                    variant="quiet"
                    selected={false}
                    aria-label={t("workspace.openOriginal")}
                    disabled={!onOpenOriginal}
                    onClick={() => {
                      if (message.reply_to_id) onOpenOriginal?.(message.reply_to_id);
                    }}
                  >
                    <ReplyPreview
                      author={replyAuthor || t("replyInConversation")}
                      message={repliedTo}
                    />
                  </SelectionButton>
                )}
                <MessageReference message={message} editing={editing}>
                  {edit ? (
                    <form
                      className="ui-stack"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        if (
                          !dirty ||
                          !edit.draft.body.trim() ||
                          !edit.revision ||
                          content.length > editLimits.content ||
                          actions.isPending
                        )
                          return;
                        try {
                          await actions.edit(edit.messageId, {
                            body: edit.draft.body,
                            content,
                            expected_revision: edit.revision,
                          });
                          closeEditor();
                        } catch {
                          /* chybu zobrazuje stav prikazu */
                        }
                      }}
                    >
                      <Textarea
                        autoFocus
                        onFocus={(event) => {
                          const field = event.currentTarget;
                          field.setSelectionRange(field.value.length, field.value.length);
                          field.scrollIntoView({ block: "nearest" });
                        }}
                        rows={3}
                        autoGrow
                        onKeyDown={(event) => {
                          if (event.nativeEvent.isComposing || actions.isPending) return;
                          if (event.key === "Escape") {
                            event.preventDefault();
                            event.stopPropagation();
                            closeEditor();
                          }
                          if (
                            event.key === "Enter" &&
                            !event.shiftKey &&
                            (!window.matchMedia?.("(pointer: coarse)").matches ||
                              event.ctrlKey ||
                              event.metaKey)
                          ) {
                            event.preventDefault();
                            event.currentTarget.form?.requestSubmit();
                          }
                        }}
                        label={t("editMessage")}
                        value={edit.draft.body}
                        maxLength={editLimits.body}
                        onChange={(event) =>
                          setEdit({
                            ...edit,
                            draft: changeText(
                              edit.draft,
                              event.target.value,
                              event.target.selectionStart,
                            ),
                          })
                        }
                        disabled={actions.isPending}
                      />
                      {content.length > editLimits.content && (
                        <p role="alert">{t("chat.mentionLimit")}</p>
                      )}
                      {actions.isError && <ErrorState error={actions.error} />}
                      <FormActions
                        onCancel={closeEditor}
                        dirty={dirty}
                        pending={actions.isPending}
                        disabled={
                          !dirty || !edit.draft.body.trim() || content.length > editLimits.content
                        }
                        submitLabel={t("saveEdit")}
                      />
                    </form>
                  ) : emojiCount ? (
                    source.body
                  ) : (
                    <div className="communication-message-text">
                      {message.deleted_at ? (
                        t("removedMessage")
                      ) : (
                        <>
                          {message.mention_all && <strong>{t("chat.everyone")} </strong>}
                          <MessageText draft={source} people={people} />
                        </>
                      )}
                    </div>
                  )}
                </MessageReference>
                {!message.deleted_at && !!message.attachment_ids?.length && (
                  <RecordAttachments
                    embedded
                    expected
                    sourceType="messages"
                    key={message.attachment_ids.join(",")}
                    sourceId={message.id}
                    sourceLabel={t("messageAttachments", { name: authorName })}
                  />
                )}
              </MessageBubble>
              {!message.deleted_at &&
                (message.acknowledgement_required ||
                  (own &&
                    message.kind === "system_post" &&
                    message.event_context?.source_type === "school_assignments")) && (
                  <MessageAcknowledgement message={message} people={people} own={own} />
                )}

              {!message.deleted_at && <MessageReactions controls={reactions} canWrite={canWrite} />}
              {onThread && (hasDiscussion || (canWrite && !message.deleted_at)) && (
                <NavigationButton
                  size="default"
                  data-thread-trigger=""
                  aria-expanded={threadOpen}
                  title={
                    threadOpen ? t("closeThread") : hasDiscussion ? t("openThread") : threadLabel
                  }
                  aria-label={[
                    threadLabel,
                    lastReplyLabel,
                    message.thread_unread_count &&
                      t("chat.threadUnread", { count: message.thread_unread_count }),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  onClick={(event) => onThread(message, event.currentTarget)}
                >
                  <MessageSquare size={16} />
                  {threadLabel}
                  {lastReply && (
                    <small aria-hidden="true">
                      {schoolDay(lastReply) === today()
                        ? timeLabel(lastReply)
                        : dateLabel(lastReply)}
                    </small>
                  )}
                  <CountIndicator
                    count={message.thread_unread_count}
                    label={t("chat.threadUnread", { count: message.thread_unread_count ?? 0 })}
                  />
                </NavigationButton>
              )}
              {actions.isError && !editing && <ErrorState error={actions.error} />}
            </div>
          </Tooltip>
        </div>
      </article>
      {threadRootId === message.id && !!next && !!message.thread_reply_count && (
        <p className="communication-day">
          {t("threadResponseCount", { count: message.thread_reply_count })}
        </p>
      )}
    </li>
  );
});
