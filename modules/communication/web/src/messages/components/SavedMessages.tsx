import {
  Avatar,
  BackButton,
  ClearFiltersButton,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  observeScrollEdges,
  Panel,
  SelectionList,
  searchText,
  useActiveNavigation,
  useAuthUser,
  useTranslation,
  WorkspaceHeader,
} from "@bod/core";
import { BookmarkMinus, Users } from "lucide-react";
import { useState } from "react";

import { conversationTitle, useConversationsById } from "../../conversations/api";
import {
  ReferenceCardsError,
  useReferenceCards,
  useReferenceTypes,
} from "../../references/components/ReferenceCards";
import { eventLabel } from "../../references/event-label";
import { useMessageActions, useSavedMessages } from "../api";
import { useChatSession } from "./ChatSession";
import { MessageResult } from "./MessageResult";

export function SavedMessages({
  onClose,
  onOpen,
}: {
  onClose: () => void;
  onOpen: (conversation: string, message: string) => void;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const session = useChatSession();
  const last = session.lastResult?.saved ? session.lastResult : undefined;
  const [query, setQuery] = useState(last?.term ?? "");
  const [visible, setVisible] = useState(last?.visible ?? 30);
  const term = searchText(query.trim());
  const saved = useSavedMessages(visible, !!term);
  const actions = useMessageActions();
  const ids = [...new Set(saved.data?.map((item) => item.conversation_id))].sort();
  const chats = useConversationsById(ids);
  const byId = new Map(chats.data?.map((chat) => [chat.id, chat]));
  const names = new Map(chats.data?.map((chat) => [chat.id, conversationTitle(chat, user?.id)]));
  const references = useReferenceCards(saved.data ?? []);
  const labels = useReferenceTypes();
  const rows = (saved.data ?? []).filter((item) => {
    if (!term) return true;
    const card = references.cards.get(item.id);
    const event = eventLabel(item);
    return searchText(
      [
        names.get(item.conversation_id),
        item.deleted_at ? "" : event ? t(event) : item.body,
        card?.display_title ?? card?.title,
        card?.context?.subject_name,
        card?.context?.group_name,
        card?.source_type && labels[card.source_type],
      ].join(" "),
    ).includes(term);
  });
  const results = useActiveNavigation<HTMLUListElement>(
    rows.length ? last?.message : undefined,
    '[aria-pressed="true"]',
    "vertical",
  );
  return (
    <Panel surface="plain" padded={false} className="communication-directory">
      <WorkspaceHeader
        title={t("savedMessages")}
        leading={<BackButton iconOnly label={t("backToConversations")} onClick={onClose} />}
      />
      <div ref={observeScrollEdges} className="communication-directory-body">
        {(!!saved.data?.length || !!query) && (
          <div className="ui-pane-filters">
            <Input
              type="search"
              aria-label={t("chat.savedFind")}
              placeholder={t("chat.savedFind")}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setVisible(30);
              }}
            />
          </div>
        )}
        <ReferenceCardsError source={references} />
        {actions.isError && <ErrorState error={actions.error} />}
        {chats.isError && <ErrorState error={chats.error} onRetry={chats.refetch} />}
        {saved.isPending ||
        (!saved.isError && !!term && (saved.loadMore || chats.isLoading || references.pending)) ? (
          <LoadingState layout="list" />
        ) : saved.isError && !saved.isFetchNextPageError ? (
          <ErrorState error={saved.error} onRetry={saved.refetch} />
        ) : !rows.length ? (
          <EmptyState
            title={t(term ? "chat.noMessages" : "chat.savedEmpty")}
            description={term ? undefined : t("chat.savedHint")}
            action={
              term ? (
                <ClearFiltersButton onClick={() => setQuery("")}>
                  {t("clearSearch")}
                </ClearFiltersButton>
              ) : undefined
            }
          />
        ) : (
          <SelectionList className="communication-directory-list" ref={results}>
            {rows.slice(0, visible).map((item) => {
              const conversation = byId.get(item.conversation_id);
              const name = names.get(item.conversation_id) || t("savedMessage");
              return (
                <li key={item.id}>
                  <MessageResult
                    message={item}
                    card={references.cards.get(item.id)}
                    heading={name}
                    date={item.saved_at}
                    selected={last?.message === item.id}
                    onOpen={() => {
                      session.lastResult = {
                        saved: true,
                        path: window.location.pathname + window.location.search,
                        message: item.id,
                        term: query,
                        visible,
                      };
                      onOpen(item.conversation_id, item.id);
                    }}
                    leading={
                      conversation?.kind === "group" ? (
                        <span className="communication-group-icon">
                          <Users size={19} />
                        </span>
                      ) : (
                        <Avatar
                          name={name}
                          src={
                            conversation?.participants?.find((person) => person.id !== user?.id)
                              ?.avatar_url
                          }
                        />
                      )
                    }
                    actions={
                      <NavigationButton
                        aria-label={t("chat.savedRemove", { name })}
                        title={t("unsaveMessage")}
                        disabled={actions.isPending}
                        onClick={() =>
                          actions.mark(item.id, "save", { active: false }).catch(() => undefined)
                        }
                      >
                        <BookmarkMinus size={18} />
                      </NavigationButton>
                    }
                  />
                </li>
              );
            })}
            {(visible < rows.length || saved.hasNextPage) && (
              <li>
                <LoadMore
                  hasMore
                  loaded={visible}
                  failed={saved.isFetchNextPageError}
                  pending={saved.isFetching || (saved.loadMore && !saved.isFetchNextPageError)}
                  onLoad={() => {
                    if (saved.isFetchNextPageError)
                      void saved.fetchNextPage({ cancelRefetch: false });
                    else setVisible((count) => count + 30);
                  }}
                />
              </li>
            )}
          </SelectionList>
        )}
      </div>
    </Panel>
  );
}
