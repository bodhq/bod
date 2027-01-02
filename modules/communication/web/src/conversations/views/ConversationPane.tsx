import type {
  ChannelRead,
  ConversationParticipant,
  ConversationView,
  MessageView,
} from "@bod/api-client";

import {
  AsyncList,
  Avatar,
  BackButton,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  queryContent,
  Tooltip,
  useAuthUser,
  usePermissions,
  useRouter,
  useScrollEdges,
  useTranslation,
  WorkspaceHeader,
} from "@bod/core";
import {
  ArrowDown,
  Hash,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Paperclip,
  Search,
} from "lucide-react";
import { type ReactElement, useCallback, useMemo, useRef } from "react";

import { useChatSession } from "../../messages/components/ChatSession";
import { Composer } from "../../messages/components/Composer";
import { MessageItem } from "../../messages/components/MessageItem";
import { draftKey, PendingMessage, useOutbox } from "../../messages/components/Outbox";
import { ReadMarker } from "../../messages/components/ReadMarker";
import { ThreadControls } from "../../messages/components/ThreadControls";
import { useDeliveryMotion } from "../../messages/hooks/useDeliveryMotion";
import { useMessageTimeline } from "../../messages/hooks/useMessageTimeline";
import { useThreadRoot } from "../../messages/hooks/useThreadRoot";
import { PersonCard } from "../../people/components/PersonCard";
import { ConnectionNotice } from "../../realtime/components/CommunicationUpdates";
import { ReferenceCards, ReferenceCardsError } from "../../references/components/ReferenceCards";
import { MessagePlaceholder } from "../../workspace/views/CommunicationLoadingView";
import { useMembers } from "../api";
import { GroupMark } from "../components/GroupMark";

export function ConversationPane({
  conversation,
  onClose,
  focused,
  onToggleFocus,
  channel,
  threadId = "",
  threadActions,
  onThread,
  active = true,
  focusMessageId = "",
  onClearFocus,
  onOpenOriginal,
  onFiles,
  onSearch,
  onMembers,
  contextView,
  selectedThread,
  showHeader = true,
  showReadOnly = true,
}: {
  conversation: ConversationView;
  onClose: () => void;
  focused?: boolean;
  onToggleFocus?: () => void;
  channel?: ChannelRead;
  threadId?: string;
  threadActions?: HTMLElement | null;
  onThread?: (message: MessageView, trigger?: HTMLElement) => void;
  active?: boolean;
  focusMessageId?: string;
  onClearFocus?: () => void;
  onOpenOriginal?: (id: string) => void;
  onFiles?: () => void;
  onSearch?: () => void;
  onMembers?: () => void;
  contextView?: string;
  selectedThread?: string;
  showHeader?: boolean;
  showReadOnly?: boolean;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const can = usePermissions();
  const { id } = conversation;
  const root = useThreadRoot(id, threadId);
  const visibleRoot = root.error ? undefined : root.data;
  const rootsOnly = !!channel && !threadId;
  const relatedReplies = !!threadId && !channel;
  const timeline = useMessageTimeline(
    conversation,
    threadId,
    focusMessageId,
    active,
    rootsOnly,
    visibleRoot,
  );
  const { messages, context, items, newest, atEnd, jump, unreadDiscussion } = timeline;
  const members = useMembers(id, !conversation.participants?.length);
  const session = useChatSession();
  const router = useRouter();
  const resultsPath =
    focusMessageId && !contextView && session.lastResult?.message === focusMessageId
      ? session.lastResult.path
      : undefined;
  const backLabel = t(session.lastResult?.saved ? "chat.backToSaved" : "chat.backToResults");
  const returnToResults = () => {
    if (resultsPath) router.replace(resultsPath, { scroll: false });
  };
  const key = draftKey(id, threadId);
  const { pending } = useOutbox();
  const delivery = pending[key];
  const composer = useRef<HTMLTextAreaElement>(null);
  const editLast = useRef<(() => void) | null>(null);
  const editable =
    can("communication.use") && !focusMessageId && !relatedReplies && channel?.can_write !== false
      ? items.findLast(
          (item) =>
            item.sent_by === user?.id &&
            !!item.revision &&
            !item.deleted_at &&
            !!item.body.trim() &&
            item.id !== threadId,
        )?.id
      : undefined;
  const dropTarget = useRef<HTMLDivElement>(null);
  const participants = useMemo(() => {
    const rows: ConversationParticipant[] = conversation.participants?.length
      ? conversation.participants
      : (members.data ?? []).map(({ user_id, ...member }) => ({ ...member, id: user_id }));
    return rows.map((person) => ({
      ...person,
      username: person.id === user?.id ? user.username : person.handle?.replace(/^@/, ""),
    }));
  }, [conversation.participants, members.data, user?.id, user?.username]);
  const byId = useMemo(
    () => new Map(items.map((item, index) => [item.id, { item, index }])),
    [items],
  );
  const people = useMemo(
    () => new Map(participants.map((person) => [person.id, person])),
    [participants],
  );
  const onReply = useCallback(
    (row: MessageView) => {
      const destination = relatedReplies ? id : key;
      if (relatedReplies) session.composeFor = id;
      session.setDraft(destination, {
        ...session.draft(destination),
        reply: {
          id: row.id,
          body: row.body,
          sent_by: row.sent_by,
          kind: row.kind,
          event_code: row.event_code,
          system_event_pristine: row.system_event_pristine,
        },
      });
      if (relatedReplies) onClose();
      else composer.current?.focus({ preventScroll: true });
    },
    [relatedReplies, session, id, key, onClose],
  );
  const openOriginal = useCallback(
    (messageId: string) => {
      if (!jump(messageId)) onOpenOriginal?.(messageId);
    },
    [jump, onOpenOriginal],
  );
  const latestLabel = timeline.newBelow
    ? t("messagesBelow", { count: timeline.newBelow })
    : t("latestMessages");
  const latest = () => {
    timeline.showLatest();
    if (focusMessageId) onClearFocus?.();
  };
  const direct = conversation.kind === "direct";
  const other = participants.find((person) => person.id !== user?.id);
  const title =
    (relatedReplies ? t("relatedReplies") : threadId ? t("thread") : channel?.name) ||
    conversation.display_title ||
    conversation.title ||
    participants
      .filter((person) => person.id !== user?.id)
      .map((person) => person.name)
      .join(", ") ||
    t("conversation");
  const groupNames =
    !direct &&
    !channel &&
    !threadId &&
    !relatedReplies &&
    (conversation.title || conversation.display_title)
      ? participants
          .filter((person) => person.id !== user?.id)
          .map((person) => person.name)
          .join(", ")
      : "";
  const actions = [
    { id: "files", label: t("chat.sharedFiles"), icon: Paperclip, run: onFiles },
    { id: "search", label: t("chat.searchChat"), icon: Search, run: onSearch },
    { id: "details", label: t("workspace.conversationContext"), icon: PanelRight, run: onMembers },
  ];
  const canWrite = channel?.can_write !== false;
  const canCompose = canWrite && (!threadId || (!!visibleRoot && !messages.isError));
  const canPin = channel
    ? !!channel.can_pin
    : conversation.created_by === user?.id || can("communication.manage");
  const lastOwn = items.at(-1)?.sent_by === user?.id ? items.at(-1)?.id : undefined;
  const streamEdges = useScrollEdges(timeline.stream);
  useDeliveryMotion(timeline.stream, delivery?.command, lastOwn, active && !focusMessageId);
  const renderHeader = (profile?: ReactElement) => (
    <WorkspaceHeader
      title={
        profile ?? (
          <Tooltip label={title}>
            <span className="communication-discussion-title">
              <span className="communication-thread-title">{title}</span>
              {groupNames && groupNames !== title && <small>{groupNames}</small>}
            </span>
          </Tooltip>
        )
      }
      leading={
        <>
          {onToggleFocus && (
            <NavigationButton
              className="communication-focus"
              aria-label={t(focused ? "chat.showDirectory" : "chat.hideDirectory")}
              title={t(focused ? "chat.showDirectory" : "chat.hideDirectory")}
              onClick={onToggleFocus}
            >
              {focused ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </NavigationButton>
          )}
          <BackButton
            iconOnly
            className="communication-back"
            data-pane-focus=""
            label={resultsPath ? backLabel : t("backToConversations")}
            onClick={resultsPath ? returnToResults : onClose}
          />
          {!profile && (
            <span className="communication-heading-avatar">
              {direct ? (
                <Avatar name={title} />
              ) : channel ? (
                <Hash size={20} />
              ) : (
                <GroupMark conversation={conversation} />
              )}
            </span>
          )}
        </>
      }
      actions={actions.map(
        ({ id, label, icon: Icon, run }) =>
          run && (
            <NavigationButton
              key={id}
              className={`communication-heading-${id}`}
              aria-label={label}
              title={label}
              aria-pressed={
                id === "details"
                  ? !!contextView && !["search", "thread", "files"].includes(contextView)
                  : contextView === id
              }
              onClick={run}
            >
              <Icon size={18} />
            </NavigationButton>
          ),
      )}
    />
  );
  return (
    <ReferenceCards messages={items}>
      <Panel
        surface="plain"
        padded={false}
        className="communication-thread"
        inert={!active || undefined}
        aria-hidden={!active || undefined}
      >
        {!showHeader ? (
          <h2 className="sr-only">{title}</h2>
        ) : direct && other && !threadId ? (
          <PersonCard
            person={{
              id: other.id,
              name: other.name,
              username: other.username,
              avatarUrl: other.avatar_url,
            }}
            wrapTrigger={renderHeader}
            onFiles={onFiles}
            onMessage={
              canCompose ? () => composer.current?.focus({ preventScroll: true }) : undefined
            }
          />
        ) : (
          renderHeader()
        )}
        <div className="communication-body" ref={dropTarget}>
          <div className="communication-drop">{t("chat.drop")}</div>
          {showHeader && <ConnectionNotice />}
          <ReferenceCardsError />
          {channel && visibleRoot && threadId && (
            <ThreadControls
              target={threadActions}
              key={threadId}
              conversationId={id}
              rootId={threadId}
              through={
                active &&
                atEnd &&
                !timeline.needsOlder &&
                !focusMessageId &&
                (visibleRoot.thread_unread_count ?? 0) > 0
                  ? newest
                  : 0
              }
            />
          )}
          {!threadId && (
            <ReadMarker
              id={id}
              newest={newest}
              latest={Math.max(newest, conversation.latest_sequence ?? 0)}
              channel={rootsOnly}
              onUnreadThread={
                unreadDiscussion && onThread ? () => onThread(unreadDiscussion) : undefined
              }
              visible={
                active &&
                !focusMessageId &&
                (atEnd || !!unreadDiscussion) &&
                !timeline.needsOlder &&
                (conversation.unread_count ?? 0) > 0
              }
            />
          )}
          <div
            className="communication-timeline"
            data-context={!!focusMessageId}
            data-discussion={!!threadId || undefined}
          >
            <section
              ref={streamEdges}
              className="communication-stream"
              role="log"
              aria-relevant="additions"
              aria-live={
                active && atEnd && !timeline.loadingOlder && !focusMessageId ? "polite" : "off"
              }
              // biome-ignore lint/a11y/noNoninteractiveTabindex: posuvna historie musi byt ovladatelna klavesnici
              tabIndex={0}
              aria-label={threadId ? title : t("messageHistory")}
              onScroll={timeline.onScroll}
            >
              <div className="communication-history">
                {!!threadId && root.isPending && <LoadingState layout="inline" />}
                {!!threadId && root.error && (
                  <ErrorState error={root.error} onRetry={() => root.refetch()} />
                )}
                {timeline.hasOlder && (
                  <div className="communication-older">
                    <Button
                      variant="secondary"
                      isLoading={timeline.loadingOlder}
                      disabled={
                        (focusMessageId ? context.isFetching : messages.isFetching) &&
                        !timeline.loadingOlder
                      }
                      onClick={timeline.loadOlder}
                    >
                      {t("older")}
                    </Button>
                  </div>
                )}
                <AsyncList
                  state={
                    focusMessageId
                      ? queryContent(context, () => items)
                      : queryContent(messages, () => items)
                  }
                  onRetry={() => (focusMessageId ? context.refetch() : messages.refetch())}
                  label={t("messageHistory")}
                  empty={
                    delivery ? null : timeline.needsOlder ? (
                      <LoadingState layout="inline" />
                    ) : (
                      <EmptyState
                        title={t(
                          rootsOnly && messages.hasNextPage
                            ? "workspace.olderThreadRoots"
                            : "startConversation",
                        )}
                      />
                    )
                  }
                  getKey={(message) => message.id}
                  className="communication-messages"
                >
                  {(item) => {
                    if (item.status === "loading")
                      return (
                        <li>
                          <MessagePlaceholder />
                        </li>
                      );
                    const message = item.data;
                    const parent = byId.get(message.reply_to_id ?? "")?.item;
                    const position = byId.get(message.id)?.index ?? 0;
                    const own = message.sent_by === user?.id;
                    return (
                      <MessageItem
                        direct={direct && !!other && !threadId}
                        message={message}
                        previous={items[position - 1]}
                        next={items[position + 1]}
                        repliedTo={parent}
                        replyAuthor={people.get(parent?.sent_by ?? "")?.name}
                        threadRootId={relatedReplies ? "" : threadId}
                        messageIdPrefix={threadId ? `thread-${threadId}-message-` : undefined}
                        onOpenOriginal={openOriginal}
                        author={
                          people.get(message.sent_by)?.name ??
                          (own ? user.display_name || user.username : undefined)
                        }
                        own={own}
                        avatar={own ? user.avatar_url : people.get(message.sent_by)?.avatar_url}
                        canPin={canPin}
                        canModerate={
                          !!channel?.can_moderate || (can("communication.manage") && canWrite)
                        }
                        canWrite={canWrite}
                        threadOpen={selectedThread === message.id}
                        onThread={rootsOnly ? onThread : undefined}
                        onRelated={!channel && !threadId ? onThread : undefined}
                        onReply={rootsOnly ? undefined : onReply}
                        replyInChat={relatedReplies}
                        people={people}
                        unreadBoundary={timeline.boundary}
                        editLast={message.id === editable ? editLast : undefined}
                        composer={composer}
                        sent={message.id === lastOwn && !focusMessageId && !delivery}
                      />
                    );
                  }}
                </AsyncList>
                {focusMessageId && context.hasNextPage && (
                  <div className="communication-newer">
                    <Button
                      variant="secondary"
                      isLoading={context.isFetchingNextPage}
                      disabled={context.isFetching && !context.isFetchingNextPage}
                      onClick={() => void context.fetchNextPage()}
                    >
                      {t("chat.newer")}
                    </Button>
                  </div>
                )}
                {delivery && (
                  <PendingMessage item={delivery} canSend={canCompose} chat={!channel} />
                )}
              </div>
            </section>
            {(focusMessageId || (!atEnd && items.length > 0)) && (
              <div className="communication-jump">
                {resultsPath && (
                  <BackButton
                    className="communication-results-back"
                    label={backLabel}
                    onClick={returnToResults}
                  />
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={latestLabel}
                  title={latestLabel}
                  onClick={latest}
                >
                  <ArrowDown size={16} />
                  <span className="communication-jump-label">{latestLabel}</span>
                </Button>
              </div>
            )}
          </div>
          {!canWrite && showReadOnly && (
            <p className="communication-note">{t("channelReadOnly")}</p>
          )}
          {canWrite && !relatedReplies && (
            <Composer
              conversationId={id}
              threadId={threadId}
              channel={!!channel}
              enabled={canCompose && active}
              people={people}
              allowEveryone={conversation.kind === "group" && can("communication.mention_all")}
              afterSubmit={latest}
              onOpenOriginal={openOriginal}
              editLast={editLast}
              input={composer}
              dropTarget={dropTarget}
            />
          )}
        </div>
      </Panel>
    </ReferenceCards>
  );
}
