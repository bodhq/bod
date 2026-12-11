import type { ChannelRead, ConversationView, MessageView } from "@bod/api-client";

import {
  AsyncList,
  Button,
  EmptyState,
  ErrorState,
  mediaAccept,
  NavigationButton,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  Textarea,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { ArrowDown, ArrowLeft, Paperclip, Pin, Send, Users, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useConversationActions, useMembers } from "../api";
import { useMessageFiles } from "../messages/useMessageFiles";
import { useMessageTimeline } from "../useMessageTimeline";
import { ConversationMembers } from "./ConversationMembers";
import { MessageItem } from "./MessageItem";

export function ConversationPane({
  conversation,
  onClose,
  draft,
  onDraftChange,
  channel,
  threadId = "",
  onThread,
  active = true,
  focusMessageId = "",
  onClearFocus,
}: {
  conversation: ConversationView;
  onClose: () => void;
  draft: string;
  onDraftChange: (value: string) => void;
  channel?: ChannelRead;
  threadId?: string;
  onThread?: (message: MessageView) => void;
  active?: boolean;
  focusMessageId?: string;
  onClearFocus?: () => void;
}) {
  const { t } = useTranslation("communication");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const timeline = useMessageTimeline(conversation.id, threadId, pinnedOnly, focusMessageId);
  const { messages, context, items, newest, atEnd } = timeline;
  const members = useMembers(conversation.id);
  const actions = useConversationActions();
  const reader = useConversationActions();
  const composer = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const attachments = useMessageFiles(`${conversation.id}:${threadId}`);
  const [preparing, setPreparing] = useState(false);
  const [sendError, setSendError] = useState<unknown>(null);
  const user = useAuthUser();
  const [reply, setReply] = useState<MessageView | null>(null);
  const can = usePermissions();
  const body = draft;
  const setBody = onDraftChange;
  const [focused, setFocused] = useState(document.hasFocus());
  useEffect(() => {
    const update = () => setFocused(document.hasFocus() && document.visibilityState === "visible");
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const [showMembers, setShowMembers] = useState(false);
  const marked = useRef(0);
  const authors = useMemo(
    () => new Map(members.data?.map((member) => [member.user_id, member.name])),
    [members.data],
  );
  const positions = useMemo(
    () => new Map(items.map((message, index) => [message.id, index])),
    [items],
  );
  useEffect(() => {
    if (
      !active ||
      pinnedOnly ||
      threadId ||
      focusMessageId ||
      !newest ||
      marked.current >= newest ||
      !focused ||
      !atEnd
    )
      return;
    marked.current = newest;
    void reader.read(conversation.id, { through_sequence: newest }).catch(() => {
      marked.current = 0;
    });
  }, [
    newest,
    conversation.id,
    focused,
    atEnd,
    reader.read,
    active,
    threadId,
    focusMessageId,
    pinnedOnly,
  ]);
  useEffect(() => {
    if (actions.isSuccess && !actions.isPending) composer.current?.focus();
  }, [actions.isPending, actions.isSuccess]);
  async function send() {
    if ((!body.trim() && !attachments.files.length) || actions.isPending || preparing) return;
    setPreparing(true);
    setSendError(null);
    try {
      const fileIds = await attachments.prepare();
      await actions.send(conversation.id, {
        body,
        file_ids: fileIds,
        reply_to_id: reply?.id ?? (threadId || null),
      });
      setReply(null);
      setBody("");
      attachments.clear();
      setPinnedOnly(false);
      onClearFocus?.();
      timeline.showLatest();
    } catch (error) {
      setSendError(error);
    } finally {
      setPreparing(false);
    }
  }
  const title =
    (threadId ? t("thread") : channel?.name) ||
    conversation.display_title ||
    conversation.title ||
    members.data
      ?.filter((member) => member.user_id !== user?.id)
      .map((member) => member.name)
      .join(", ") ||
    t("conversation");
  return (
    <Panel className="communication-thread">
      <PanelHeader
        actionLayout="inline"
        title={title}
        description={t(
          threadId
            ? "threadHint"
            : channel
              ? "channel"
              : conversation.kind === "direct"
                ? "direct"
                : "groupChat",
        )}
        actions={
          <>
            <NavigationButton aria-label={t("backToConversations")} onClick={onClose}>
              <ArrowLeft />
            </NavigationButton>
            {!threadId && (
              <NavigationButton
                aria-label={t("pinnedMessages")}
                aria-pressed={pinnedOnly}
                onClick={() => {
                  setPinnedOnly((value) => !value);
                  onClearFocus?.();
                }}
              >
                <Pin size={18} />
              </NavigationButton>
            )}
            <NavigationButton aria-label={t("members")} onClick={() => setShowMembers(true)}>
              <Users />
            </NavigationButton>
          </>
        }
      />
      {focusMessageId && (
        <div className="ui-stack">
          <p>{t("messageContextHint")}</p>
          <NavigationButton
            size="default"
            aria-label={t("latestMessages")}
            onClick={() => {
              timeline.showLatest();
              onClearFocus?.();
            }}
          >
            {t("latestMessages")}
          </NavigationButton>
        </div>
      )}
      <section
        ref={timeline.stream}
        className="communication-stream"
        role="log"
        aria-relevant="additions text"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: posuvna historie musi byt ovladatelna klavesnici
        tabIndex={0}
        aria-label={t("messageHistory")}
        onScroll={timeline.onScroll}
      >
        {!focusMessageId && messages.hasNextPage && (
          <Button
            variant="secondary"
            isLoading={messages.isFetchingNextPage}
            disabled={messages.isFetching && !messages.isFetchingNextPage}
            onClick={() => void timeline.loadOlder()}
          >
            {t("older")}
          </Button>
        )}
        <AsyncList
          state={
            focusMessageId
              ? queryContent(context, () => items)
              : queryContent(messages, () => items)
          }
          onRetry={() => (focusMessageId ? context.refetch() : messages.refetch())}
          label={t("messageHistory")}
          empty={<EmptyState title={t(pinnedOnly ? "noPinnedMessages" : "startConversation")} />}
          getKey={(message) => message.id}
          className="communication-messages"
        >
          {(item) => {
            if (item.status === "loading") return <RecordRow pending />;
            const message = item.data;
            const index = positions.get(message.id) ?? 0;
            const author =
              authors.get(message.sent_by) ??
              (message.sent_by === user?.id
                ? (user.display_name ?? user.username)
                : t("unknownPerson"));
            return (
              <MessageItem
                message={message}
                previous={items[index - 1]}
                author={author}
                own={message.sent_by === user?.id}
                avatar={
                  message.sent_by === user?.id
                    ? user?.avatar_url
                    : conversation.participants?.find((person) => person.id === message.sent_by)
                        ?.avatar_url
                }
                canPin={
                  channel
                    ? channel.can_moderate
                    : conversation.created_by === user?.id || can("communication.manage")
                }
                canWrite={channel?.can_write !== false}
                onThread={threadId ? undefined : onThread}
                onReply={(row) => {
                  if (channel && !threadId && onThread) onThread(row);
                  else {
                    setReply(row);
                    composer.current?.focus();
                  }
                }}
                mentions={Object.fromEntries(authors)}
              />
            );
          }}
        </AsyncList>
      </section>
      {channel?.can_write === false ? (
        <p>{t("channelReadOnly")}</p>
      ) : (
        <form
          className="communication-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {sendError != null && <ErrorState error={sendError} />}
          {attachments.error != null && <ErrorState error={attachments.error} />}
          {reader.isError && atEnd && (
            <ErrorState
              error={reader.error}
              onRetry={() => {
                void reader
                  .read(conversation.id, { through_sequence: newest })
                  .then(() => {
                    marked.current = newest;
                  })
                  .catch(() => {});
              }}
            />
          )}
          {reply && (
            <div className="ui-stack">
              <p>{t("replyingTo", { body: reply.body.slice(0, 120) })}</p>
              <NavigationButton
                size="default"
                aria-label={t("cancelReply")}
                onClick={() => setReply(null)}
              >
                {t("cancelReply")}
              </NavigationButton>
            </div>
          )}
          <Textarea
            ref={composer}
            disabled={actions.isPending || preparing}
            label={t("message")}
            placeholder={t("writeMessage")}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={20000}
            rows={2}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void send();
              }
            }}
          />
          {attachments.files.length > 0 && (
            <ul className="communication-queued-files">
              {attachments.files.map((file) => (
                <li
                  key={`${file.name}:${file.size}:${file.lastModified}`}
                  className="communication-queued-file"
                >
                  <span>{file.name}</span>
                  <NavigationButton
                    aria-label={t("removeFile", { name: file.name })}
                    disabled={preparing}
                    onClick={() => attachments.remove(file)}
                  >
                    <X size={16} />
                  </NavigationButton>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={fileInput}
            hidden
            type="file"
            multiple
            accept={mediaAccept}
            onChange={(event) => {
              attachments.add(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          <div className="page-actions">
            <NavigationButton
              aria-label={t("attachFiles")}
              disabled={preparing || actions.isPending}
              onClick={() => fileInput.current?.click()}
            >
              <Paperclip size={18} />
            </NavigationButton>
            {!atEnd && (
              <NavigationButton
                aria-label={t("latestMessages")}
                title={t("latestMessages")}
                onClick={timeline.showLatest}
              >
                <ArrowDown aria-hidden="true" />
              </NavigationButton>
            )}
            <small>{t("sendHint")}</small>
            <Button
              type="submit"
              disabled={!body.trim() && !attachments.files.length}
              isLoading={actions.isPending || preparing}
            >
              <Send aria-hidden="true" />
              {t("send")}
            </Button>
          </div>
        </form>
      )}
      {showMembers && (
        <ConversationMembers
          conversation={conversation}
          readOnly={!!channel}
          onClose={() => setShowMembers(false)}
          onLeave={onClose}
        />
      )}
    </Panel>
  );
}
