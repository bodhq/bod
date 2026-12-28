import type { ChannelRead, ConversationView } from "@bod/api-client";

import {
  AsyncContent,
  Button,
  ClearFiltersButton,
  EmptyState,
  ErrorState,
  ItemTitle,
  LoadMore,
  NavigationButton,
  queryContent,
  SelectionList,
  useActiveNavigation,
  useAuthUser,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { Bookmark, Mail, MessagesSquare, PencilLine, SquarePen } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { PendingNotices } from "../../messages/components/Announcements";
import { useChatSession } from "../../messages/components/ChatSession";
import { DraftList } from "../../messages/components/DraftList";
import { usePendingNotices } from "../../messages/queries";
import { PeopleDirectory } from "../../people/views/PeopleDirectory";
import { DirectoryMenu } from "../../workspace/components/DirectoryMenu";
import { DirectoryPane } from "../../workspace/components/DirectoryPane";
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
  function clearSearch() {
    setInput("");
    setSearch("");
  }
  const unreadOnly = filter === "unread";
  const drafts = filter === "drafts";
  const filters = [
    { id: "all", label: t("chat.showAll"), icon: MessagesSquare },
    { id: "unread", label: t("chat.unreadOnly"), icon: Mail },
    { id: "drafts", label: t("drafts"), icon: PencilLine },
  ];
  const currentFilter = drafts ? "drafts" : unreadOnly ? "unread" : "all";
  const currentLabel = drafts
    ? t("drafts")
    : unreadOnly
      ? t("chat.unreadOnly")
      : t("conversations");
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
  const favorites = [
    ...(list.data?.filter((item) => pinned.has(item.id)) ?? []),
    ...(pins.data ?? []),
  ];
  // server radi vsechny druhy chatu spolecne podle posledni viditelne aktivity
  const groups = [
    { title: t("chat.favorites"), items: favorites },
    {
      title: favorites.length ? t("chat.recent") : "",
      items: list.data?.filter((item) => !pinned.has(item.id)),
    },
  ];
  const container = useActiveNavigation<HTMLDivElement>(
    list.data ? selected : undefined,
    "[data-chat-row] .ui-selection[aria-pressed=true]",
    "vertical",
  );
  const titleFor = (item: ConversationView) =>
    (item.channel &&
      t("chat.channelTitle", {
        team: item.channel.team_name,
        channel: item.channel.channel_name,
      })) ||
    conversationTitle(item, user?.id) ||
    directory
      .get(item.id)
      ?.data?.filter((person) => person.user_id !== user?.id)
      .map((person) => person.name)
      .join(", ");
  return (
    <DirectoryPane
      title={
        <DirectoryMenu
          title={currentLabel}
          label={t("chat.filterName", { name: currentLabel })}
          value={currentFilter}
          options={filters}
          onChange={(id) => {
            if (drafts || id === "drafts") clearSearch();
            setFilter(id === "all" ? "" : id);
          }}
        />
      }
      label={t(drafts ? "findDraft" : "chat.findChat")}
      placeholder={t(drafts ? "findDraft" : "chat.inboxSearch")}
      query={input}
      onInput={setInput}
      ready={input.trim() === search}
      maxLength={200}
      onSearch={drafts ? undefined : onSearch}
      list={container}
      actions={
        <>
          <NavigationButton
            data-pane-trigger=""
            aria-label={t("savedMessages")}
            aria-pressed={saved}
            title={t("savedMessages")}
            onClick={onSaved}
          >
            <Bookmark size={18} />
          </NavigationButton>
          <NavigationButton
            data-pane-focus=""
            aria-pressed={selected === "new"}
            data-pane-trigger=""
            aria-label={t("newConversation")}
            title={t("newConversation")}
            onClick={onCreate}
          >
            <SquarePen size={18} />
          </NavigationButton>
        </>
      }
    >
      {drafts ? (
        <DraftList onClear={clearSearch} selected={selected} search={search} onResume={onResume} />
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
                      <ClearFiltersButton
                        onClick={() => {
                          clearSearch();
                          setFilter("");
                        }}
                      >
                        {t("chat.showAll")}
                      </ClearFiltersButton>
                    }
                  />
                ) : search.trim() ? null : (
                  <EmptyState
                    title={t("startConversation")}
                    action={
                      <Button onClick={onCreate}>
                        <SquarePen aria-hidden="true" />
                        {t("chat.friends")}
                      </Button>
                    }
                  />
                )
              ) : (
                groups.map(
                  ({ title, items }) =>
                    !!items?.length && (
                      <section className="communication-chat-group" key={title}>
                        {title && <ItemTitle group>{title}</ItemTitle>}
                        <SelectionList>
                          {items.map((item) => (
                            <ConversationRow
                              key={item.id}
                              conversation={item}
                              selected={item.id === selected}
                              channel={!!item.channel || channels.has(item.id)}
                              title={titleFor(item)}
                              pending={directory.get(item.id)?.isPending ?? false}
                              error={directory.get(item.id)?.error}
                              onRetry={() => void directory.get(item.id)?.refetch()}
                              onOpen={() => onOpen(item)}
                            />
                          ))}
                        </SelectionList>
                      </section>
                    ),
                )
              )
            }
          </AsyncContent>
          {list.continuation && <LoadMore {...list.continuation} />}
          {!unreadOnly && !!search.trim() && (
            <PeopleDirectory
              onClear={clearSearch}
              key={search}
              search={search}
              listed={list.data}
            />
          )}
        </>
      )}
    </DirectoryPane>
  );
}
