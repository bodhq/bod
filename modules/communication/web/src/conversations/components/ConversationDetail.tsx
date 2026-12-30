import type { ChannelRead, ConversationView, MessageView } from "@bod/api-client";

import {
  BackButton,
  ChoiceGroup,
  NavigationButton,
  observeScrollEdges,
  playMotion,
  SettingsList,
  SwitchField,
  useContainerMatch,
  useOverlayPresence,
  usePanelMotion,
  useQueryValue,
  useTranslation,
  WorkspaceHeader,
} from "@bod/core";
import { ListTodo, Paperclip, Pin, Settings2, Users, X } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { useChatPreferences, useChatSession } from "../../messages/components/ChatSession";
import { ConversationPins } from "../../messages/components/ConversationPins";
import { MessageFinder } from "../../messages/components/MessageFinder";
import { draftKey } from "../../messages/components/Outbox";
import { detailMotion, directoryMotion, drawerMotion } from "../../workspace/panel-motion";
import { ConversationPane } from "../views/ConversationPane";
import { ConversationMembers } from "./ConversationMembers";
import { ChannelTasks, SharedItems } from "./SharedItems";

// 22 rem pro kanál, 1 rem mezera a 21 rem pro odpovědi.
const threadWidth = (rem: number) => 44 * rem;
const splitWidth = (rem: number) => 52 * rem;

function adaptiveMotion(layout: HTMLElement) {
  return layout.dataset.split === "true" ? detailMotion(layout) : drawerMotion(layout);
}

export function ConversationDetail({
  conversation,
  onClose,
  channel,
  focusMessageId,
  onClearFocus,
  searchScope = "",
  initialQuery = "",
  onSearch,
  onOpenMessage,
}: {
  conversation: ConversationView;
  onClose: () => void;
  channel?: ChannelRead;
  focusMessageId?: string;
  onClearFocus?: () => void;
  searchScope?: string;
  initialQuery?: string;
  onSearch: () => void;
  onOpenMessage: (conversationId: string, messageId: string) => void;
}) {
  const session = useChatSession();
  const preferences = useChatPreferences(conversation.id);
  const [threadActions, setThreadActions] = useState<HTMLSpanElement | null>(null);
  const [rootId, setThread] = useQueryValue("thread");
  const [panel, setPanel] = useQueryValue("panel");
  const { t } = useTranslation("communication");
  const layout = useRef<HTMLDivElement>(null);
  const wide = useContainerMatch(layout, splitWidth);
  const fitsThread = useContainerMatch(layout, threadWidth);
  const [focused, setFocused] = useState(false);
  const mode = searchScope
    ? "search"
    : panel === "closed"
      ? ""
      : ["members", "pins", "files", "settings"].includes(panel) || (channel && panel === "work")
        ? panel
        : rootId
          ? "thread"
          : wide && !session.panelClosed
            ? "members"
            : "";
  const aside = useRef<HTMLElement>(null);
  usePanelMotion(layout, !focused, directoryMotion);
  usePanelMotion(layout, !!mode, wide ? detailMotion : fitsThread ? adaptiveMotion : drawerMotion);
  const present = useOverlayPresence(aside, !!mode);
  const [lastContext, setLastContext] = useState({ mode, rootId, searchScope });
  useLayoutEffect(() => {
    if (mode) setLastContext({ mode, rootId, searchScope });
  }, [mode, rootId, searchScope]);
  const context = mode ? { mode, rootId, searchScope } : lastContext;
  const split = context.mode === "thread" ? fitsThread : wide;
  const fullThread = context.mode === "thread" && !split;
  const closePanel = useCallback(() => {
    if (split) session.panelClosed = true;
    setPanel("closed", { thread: "", search: "" });
  }, [session, split, setPanel]);
  const contextTrigger = useRef<HTMLElement | null>(null);
  const openThread = useCallback(
    (message: MessageView, trigger?: HTMLElement) => {
      const root = message.thread_root_id || message.id;
      if (trigger && mode === "thread" && root === rootId) return closePanel();
      if (
        channel &&
        channel.can_write !== false &&
        !message.thread_reply_count &&
        !message.thread_root_id
      )
        session.composeFor = draftKey(conversation.id, root);
      contextTrigger.current = trigger ?? null;
      setThread(root, { panel: "thread", search: "" });
    },
    [setThread, session, conversation.id, channel, mode, rootId, closePanel],
  );
  const openOriginal = useCallback(
    (id: string) => setThread("", { message: id, panel: "closed", search: "" }),
    [setThread],
  );
  const contextPanel = useRef<HTMLDivElement>(null);
  const previousMode = useRef(mode);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    // pri zmene sekce uvnitr otevreneho panelu zustane jeho sirka na miste
    const motion =
      mode && previousMode.current && previousMode.current !== mode && contextPanel.current
        ? playMotion(
            contextPanel.current,
            [
              { opacity: 0.8, translate: "var(--bod-space-1) 0" },
              { opacity: 1, translate: "none" },
            ],
            "control",
          )
        : undefined;
    if (mode && mode !== previousMode.current) {
      if (
        (mode !== "thread" || !contextTrigger.current?.isConnected) &&
        focused instanceof HTMLElement &&
        layout.current?.contains(focused) &&
        !contextPanel.current?.contains(focused)
      ) {
        contextTrigger.current = focused;
      }
    } else if (!mode && previousMode.current) {
      const needsFocus = focused === document.body || contextPanel.current?.contains(focused);
      if (needsFocus) {
        const target = contextTrigger.current?.isConnected
          ? contextTrigger.current
          : layout.current?.querySelector<HTMLElement>(
              ".communication-thread button[aria-pressed]",
            );
        target?.focus({ preventScroll: true });
      }
    }
    previousMode.current = mode;
    return () => motion?.cancel();
  }, [mode]);
  const changePanel = (value: string) => {
    if (split) session.panelClosed = false;
    setPanel(value, { search: "", thread: "" });
  };
  useLayoutEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "f" ||
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector("dialog[open], [role=dialog][aria-modal=true]")
      )
        return;
      if (!layout.current?.getClientRects().length) return;
      event.preventDefault();
      if (mode === "search")
        contextPanel.current?.querySelector<HTMLInputElement>("input")?.select();
      else onSearch();
    };
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, [mode, onSearch]);
  const sections = [
    { id: "members", label: t("members"), icon: Users },
    { id: "pins", label: t("pinnedMessages"), icon: Pin },
    { id: "files", label: t("chat.sharedFiles"), icon: Paperclip },
    ...(channel ? [{ id: "work", label: t("shared.work"), icon: ListTodo }] : []),
    { id: "settings", label: t("chat.settings"), icon: Settings2 },
  ];
  const section = sections.find((item) => item.id === context.mode);
  useLayoutEffect(() => {
    if (
      !mode ||
      split ||
      mode === "search" ||
      contextPanel.current?.contains(document.activeElement)
    )
      return;
    contextPanel.current
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
  }, [mode, split]);
  return (
    <div
      ref={layout}
      className="communication-thread-layout"
      data-thread={!!mode || undefined}
      data-split={split}
      data-full-thread={fullThread || undefined}
      data-focused={focused || undefined}
    >
      <ConversationPane
        focused={focused}
        onToggleFocus={() => setFocused((value) => !value)}
        conversation={conversation}
        onClose={onClose}
        channel={channel}
        active={!mode || split}
        onFiles={() => (mode === "files" ? closePanel() : changePanel("files"))}
        onSearch={mode === "search" ? closePanel : onSearch}
        onMembers={() =>
          mode && !["search", "thread", "files"].includes(mode)
            ? closePanel()
            : changePanel("members")
        }
        contextView={mode}
        selectedThread={mode === "thread" ? rootId : undefined}
        onThread={openThread}
        onOpenOriginal={openOriginal}
        focusMessageId={focusMessageId}
        onClearFocus={onClearFocus}
      />
      {present && !split && (
        <button
          type="button"
          className="communication-context-dismiss"
          tabIndex={-1}
          inert={!mode || undefined}
          aria-label={t("workspace.closeContext")}
          onClick={closePanel}
        >
          <span className="ui-drawer-shade" aria-hidden="true" />
        </button>
      )}
      {present && context.mode && (
        <aside
          ref={aside}
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              !event.defaultPrevented &&
              !(event.target as HTMLElement).closest(".ui-popover,dialog")
            ) {
              event.stopPropagation();
              closePanel();
            }
          }}
          aria-label={
            context.mode !== "thread"
              ? t("workspace.conversationContext")
              : channel
                ? t("channelThread", { name: channel.name })
                : t("relatedReplies")
          }
          className="communication-context-panel ui-context-pane"
          data-docked="end"
          data-discussion={context.mode === "thread" || undefined}
          aria-hidden={!mode || undefined}
          inert={!mode || undefined}
        >
          <div ref={contextPanel} className="communication-context-content">
            <WorkspaceHeader
              leading={
                fullThread ? (
                  <BackButton iconOnly label={t("backToChat")} onClick={closePanel} />
                ) : undefined
              }
              title={
                section ? (
                  section.label
                ) : context.mode === "search" ? (
                  t(
                    context.searchScope.startsWith("author:")
                      ? "people.authorMessages"
                      : "searchMessages",
                  )
                ) : !channel ? (
                  t("relatedReplies")
                ) : split ? (
                  t("thread")
                ) : (
                  <span className="communication-discussion-title">
                    {t("thread")}
                    <small>#{channel.name}</small>
                  </span>
                )
              }
              actions={
                <>
                  {channel && context.mode === "thread" && <span ref={setThreadActions} />}
                  {!fullThread && (
                    <NavigationButton aria-label={t("workspace.closeContext")} onClick={closePanel}>
                      <X size={18} />
                    </NavigationButton>
                  )}
                </>
              }
            />
            {section && (
              <div className="communication-context-tabs">
                <ChoiceGroup
                  layout="icons"
                  variant="filter"
                  label={t("workspace.conversationContext")}
                  value={section.id}
                  onChange={changePanel}
                  options={sections.map(({ id, label, icon: Icon }) => ({
                    value: id,
                    label,
                    content: <Icon size={18} aria-hidden="true" />,
                  }))}
                />
              </div>
            )}
            {context.mode === "settings" ? (
              <div ref={observeScrollEdges} className="communication-directory-body">
                <SettingsList>
                  <SwitchField
                    label={t("chat.pinChat")}
                    checked={preferences.pinned}
                    onChange={() => session.toggle(conversation.id, "pinned")}
                  />
                  <SwitchField
                    label={t("chat.quietChat")}
                    checked={preferences.muted}
                    onChange={() => session.toggle(conversation.id, "muted")}
                  />
                </SettingsList>
                <p className="communication-note">{t("chat.localSettings")}</p>
              </div>
            ) : context.mode === "files" ? (
              <SharedItems
                id={conversation.id}
                selected={focusMessageId}
                open={(id) =>
                  setPanel(split ? "files" : "closed", { message: id, thread: "", search: "" })
                }
              />
            ) : context.mode === "work" && channel ? (
              <ChannelTasks id={channel.id} />
            ) : context.mode === "search" ? (
              <MessageFinder
                key={`${context.searchScope}:${initialQuery}`}
                initialQuery={initialQuery}
                selectedId={focusMessageId}
                scope={context.searchScope}
                showHeader={false}
                onOpen={(id, message) => {
                  if (split && id === conversation.id) setThread("", { message });
                  else onOpenMessage(id, message);
                }}
              />
            ) : context.mode === "members" ? (
              <ConversationMembers
                conversation={conversation}
                readOnly={!!channel}
                onLeave={onClose}
              />
            ) : context.mode === "pins" ? (
              <ConversationPins
                conversation={conversation}
                selectedId={focusMessageId}
                onOpen={(id) =>
                  setPanel(split ? "pins" : "closed", { message: id, thread: "", search: "" })
                }
              />
            ) : (
              !!context.rootId && (
                <ConversationPane
                  key={context.rootId}
                  conversation={conversation}
                  onClose={closePanel}
                  onOpenOriginal={openOriginal}
                  channel={channel}
                  threadId={context.rootId}
                  threadActions={threadActions}
                  active={!!mode}
                  showReadOnly={!split}
                  onSearch={onSearch}
                  showHeader={false}
                />
              )
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
