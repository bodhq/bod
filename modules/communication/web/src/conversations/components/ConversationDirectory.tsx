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
import { useState, useSyncExternalStore } from "react";

import { PendingNotices } from "../../messages/components/Announcements";
import { useChatSession } from "../../messages/components/ChatSession";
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
  onCreate,
  saved,
  onSaved,
  onSearch,
}: {
  selected: string;
  channels: Map<string, ChannelRead>;
  onOpen: (item: ConversationView) => void;
  onNotice: (conversation: string, message: string) => void;
  onCreate: () => void;
  saved: boolean;
  onSaved: () => void;
  onSearch: (term: string) => void;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useQueryValue("inbox");
  const unreadOnly = filter === "unread";
  const list = useConversations(search, unreadOnly);
  const directory = useConversationDirectory(list.data);
  const session = useChatSession();
  const pinned = new Set(
    useSyncExternalStore(session.subscribe, session.pins).split(",").filter(Boolean),
  );
  const missing =
    !unreadOnly && list.data && !search.trim()
      ? [...pinned].filter((id) => !list.data.some((item) => item.id === id))
      : [];
  const pins = useConversationsById(missing);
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
            onSearch(search.trim());
          }}
        >
          <Input
            aria-label={t("chat.findChat")}
            placeholder={t("chat.findChat")}
            value={search}
            type="search"
            enterKeyHint="search"
            maxLength={200}
            onChange={(event) => {
              setSearch(event.target.value);
              list.setOffset(0);
            }}
          />
          <NavigationButton
            aria-label={t("searchMessages")}
            title={t("workspace.searchAll")}
            onClick={() => onSearch(search.trim())}
          >
            <Search size={18} />
          </NavigationButton>
        </form>
        <ChoiceGroup
          variant="filter"
          label={t("conversations")}
          value={unreadOnly ? "unread" : "all"}
          onChange={(value) => {
            list.setOffset(0);
            setFilter(value === "all" ? "" : value);
          }}
          options={[
            { value: "all", label: t("chat.all") },
            { value: "unread", label: t("chat.unreadOnly") },
          ]}
        />
        <div ref={container} className="communication-conversations">
          {!search && <PendingNotices open={onNotice} />}
          {pins.isError && <ErrorState error={pins.error} onRetry={pins.refetch} />}
          <AsyncContent state={queryContent(list)} onRetry={() => list.refetch()}>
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
        </div>
        {!unreadOnly && (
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
