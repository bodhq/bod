import type { ChannelRead, ConversationView } from "@bod/api-client";

import {
  AsyncContent,
  Button,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  Input,
  NavigationButton,
  Pagination,
  Panel,
  queryContent,
  useActiveNavigation,
  useAuthUser,
  useQueryValue,
  useTranslation,
  WorkspaceHeader,
} from "@bod/core";
import { Bookmark, Search, SquarePen } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { PendingNotices } from "../../messages/components/Announcements";
import { useChatSession } from "../../messages/components/ChatSession";
import { DraftList } from "../../messages/components/DraftList";
import { usePendingNotices } from "../../messages/queries";
import { PeopleDirectory } from "../../people/views/PeopleDirectory";
import { ConversationPlaceholders } from "../../workspace/views/CommunicationLoadingView";
import {
  conversationTitle,
  useConversationDirectory,
  useConversations,
  useConversationsById,
} from "../api";
import { ConversationRow } from "./ConversationRow";

export function ConversationDirectory({
  selected,
  channels,
  onOpen,
  onNotice,
  onResume,
  onCreate,
  saved,
  onSaved,
  onSearch,
}: {
  selected: string;
  channels: Map<string, ChannelRead>;
  onOpen: (item: ConversationView) => void;
  onResume: (id: string, thread: string) => void;
  onNotice: (conversation: string, message: string) => void;
  onCreate: () => void;
  saved: boolean;
  onSaved: () => void;
  onSearch: (term: string) => void;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const next = input.trim();
    if (next === search) return;
    const timer = window.setTimeout(() => setSearch(next), next ? 200 : 0);
    return () => window.clearTimeout(timer);
  }, [input, search]);
  const [filter, setFilter] = useQueryValue("inbox");
  const unreadOnly = filter === "unread";
  const drafts = filter === "drafts";
  const list = useConversations(drafts ? "" : search, unreadOnly);
  const directory = useConversationDirectory(list.data);
  const notices = usePendingNotices(!drafts && !search);
  const session = useChatSession();
  const pinned = new Set(
    useSyncExternalStore(session.subscribe, session.pins).split(",").filter(Boolean),
  );
  const missing =
    !drafts && !unreadOnly && list.data && !search.trim()
      ? [...pinned].filter((id) => !list.data.some((item) => item.id === id))
      : [];
  const pins = useConversationsById(missing);
  const retryList = () => {
    if (!search && notices.isError) void notices.refetch();
    if (pins.isError) void pins.refetch();
    return list.refetch();
  };
  const groups = [
    {
      title: t("chat.favorites"),
      items: [...(list.data?.filter((item) => pinned.has(item.id)) ?? []), ...(pins.data ?? [])],
    },
    {
      title: t("chat.directList"),
      items: list.data?.filter((item) => !pinned.has(item.id) && item.kind === "direct"),
    },
    {
      title: t("chat.groupList"),
      items: list.data?.filter(
        (item) => !pinned.has(item.id) && item.kind === "group" && !channels.has(item.id),
      ),
    },
    {
      title: t("workspace.channels"),
      items: list.data?.filter((item) => !pinned.has(item.id) && channels.has(item.id)),
    },
  ];
  const container = useActiveNavigation<HTMLDivElement>(
    list.data ? selected : undefined,
    "[data-chat-row] .ui-selection[aria-pressed=true]",
    "vertical",
  );
  const titleFor = (item: ConversationView) =>
    conversationTitle(item, user?.id) ||
    directory
      .get(item.id)
      ?.data?.filter((person) => person.user_id !== user?.id)
      .map((person) => person.name)
      .join(", ");
  return (
    <Panel surface="plain" padded={false} className="communication-directory">
      <WorkspaceHeader
        title={t("conversations")}
        actions={
          <>
            <NavigationButton
              aria-label={t("savedMessages")}
              aria-pressed={saved}
              title={t("savedMessages")}
              onClick={onSaved}
            >
              <Bookmark size={18} />
            </NavigationButton>
            <NavigationButton
              aria-pressed={selected === "new"}
              aria-label={t("newConversation")}
              title={t("newConversation")}
              onClick={onCreate}
            >
              <SquarePen size={18} />
            </NavigationButton>
          </>
        }
      />
      <div className="communication-directory-body">
        <form
          className="communication-search-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!drafts) onSearch(input.trim());
          }}
        >
          <Input
            aria-label={t(drafts ? "findDraft" : "chat.findChat")}
            placeholder={t(drafts ? "findDraft" : "chat.findChat")}
            value={input}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape" && input) {
                event.preventDefault();
                setInput("");
                list.setOffset(0);
              }
              if (event.key === "ArrowDown" && input.trim() === search) {
                const first = container.current?.querySelector<HTMLButtonElement>(".ui-selection");
                if (first) {
                  event.preventDefault();
                  first.focus();
                }
              }
            }}
            type="search"
            enterKeyHint="search"
            maxLength={200}
            onChange={(event) => {
              setInput(event.target.value);
              list.setOffset(0);
            }}
          />
          {!drafts && (
            <NavigationButton
              aria-label={t("searchMessages")}
              title={t("workspace.searchAll")}
              onClick={() => onSearch(input.trim())}
            >
              <Search size={18} />
            </NavigationButton>
          )}
        </form>
        <ChoiceGroup
          variant="filter"
          label={t("conversations")}
          value={drafts ? "drafts" : unreadOnly ? "unread" : "all"}
          onChange={(value) => {
            list.setOffset(0);
            if (drafts || value === "drafts") {
              setInput("");
              setSearch("");
            }
            setFilter(value === "all" ? "" : value);
          }}
          options={[
            { value: "all", label: t("chat.all") },
            { value: "unread", label: t("chat.unreadOnly") },
            { value: "drafts", label: t("drafts") },
          ]}
        />
        <div ref={container} className="communication-conversations">
          {drafts ? (
            <DraftList selected={selected} search={search} onResume={onResume} />
          ) : (
            <>
              {!search && !(notices.isError && list.isError) && (
                <PendingNotices pending={notices} open={onNotice} />
              )}
              {pins.isError && !list.isError && (
                <ErrorState error={pins.error} onRetry={pins.refetch} />
              )}
              <AsyncContent state={queryContent(list)} onRetry={retryList}>
                {(state) =>
                  state.status === "loading" ? (
                    <ConversationPlaceholders />
                  ) : !state.data.length && !pins.data?.length ? (
                    unreadOnly ? (
                      <EmptyState
                        title={t(search.trim() ? "noMatches" : "chat.caughtUp")}
                        action={
                          <Button variant="secondary" onClick={() => setFilter("")}>
                            {t("chat.showAll")}
                          </Button>
                        }
                      />
                    ) : search.trim() ? null : (
                      <EmptyState
                        title={t("startConversation")}
                        action={<Button onClick={onCreate}>{t("chat.friends")}</Button>}
                      />
                    )
                  ) : (
                    groups.map(
                      ({ title, items }) =>
                        !!items?.length && (
                          <section className="communication-chat-group" key={title}>
                            <h3>{title}</h3>
                            <ul className="ui-plain-list ui-selection-list">
                              {items.map((item) => (
                                <ConversationRow
                                  key={item.id}
                                  conversation={item}
                                  selected={item.id === selected}
                                  channel={channels.has(item.id)}
                                  title={titleFor(item)}
                                  pending={directory.get(item.id)?.isPending ?? false}
                                  error={directory.get(item.id)?.error}
                                  onRetry={() => void directory.get(item.id)?.refetch()}
                                  onOpen={() => onOpen(item)}
                                />
                              ))}
                            </ul>
                          </section>
                        ),
                    )
                  )
                }
              </AsyncContent>
              {!unreadOnly && !!search.trim() && (
                <section className="ui-stack">
                  <h3>{t("people.title")}</h3>
                  <PeopleDirectory key={search} search={search} />
                </section>
              )}
            </>
          )}
        </div>
        {!drafts && !unreadOnly && (
          <Pagination
            offset={list.offset}
            count={list.data?.length ?? 0}
            pending={list.isFetching}
            onChange={list.setOffset}
          />
        )}
      </div>
    </Panel>
  );
}
