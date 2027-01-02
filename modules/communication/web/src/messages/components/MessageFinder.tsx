import {
  BackButton,
  ChoiceGroup,
  ClearFiltersButton,
  DateRangePicker,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  observeScrollEdges,
  Panel,
  RecordAttachments,
  SelectionList,
  useActiveNavigation,
  usePagedRows,
  useTranslation,
  WorkspaceHeader,
} from "@bod/core";
import { SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";

import { useConversationTitles } from "../../conversations/api";
import { ReferenceCardsError, useReferenceCards } from "../../references/components/ReferenceCards";
import { messageApi } from "../api";
import { searchPageSize, searchQueryLimit } from "../limits";
import { type SearchResultOrigin, useChatSession } from "./ChatSession";
import { MessageResult } from "./MessageResult";

// pro hledani ve zpravach, jednotlive nalezy zobraz pres MessageResult.
export function MessageFinder({
  filesOnly = false,
  onOpen,
  selectedId = "",
  scope = "all",
  initialQuery = "",
  onClose,
  showHeader = true,
}: {
  filesOnly?: boolean;
  onOpen: (conversationId: string, messageId: string) => void;
  selectedId?: string;
  scope?: string;
  initialQuery?: string;
  onClose?: () => void;
  showHeader?: boolean;
}) {
  const { t } = useTranslation("communication");
  const authorId = scope.startsWith("author:") ? scope.slice("author:".length) : "";
  const conversationId = !authorId && scope !== "all" ? scope : "";
  const title = t(authorId ? "people.authorMessages" : "searchMessages");
  const session = useChatSession();
  const [origin, setOrigin] = useState(() => {
    const last = session.lastResult;
    return !last?.saved && last?.path === window.location.pathname + window.location.search
      ? last
      : undefined;
  });
  const [query, setQuery] = useState(origin?.term ?? initialQuery);
  const [term, setTerm] = useState(query);

  const [composing, setComposing] = useState(false);
  useEffect(() => {
    const next = query.trim();
    if (composing || next === term) return;
    const timer = window.setTimeout(
      () => {
        session.lastResult = undefined;
        setOrigin(undefined);
        setTerm(next);
      },
      next ? 280 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [query, term, session, composing]);
  const [expanded, setExpanded] = useState(origin?.expanded ?? false);
  const [dates, setDates] = useState(origin?.dates ?? { from: "", to: "" });
  const [attachments, setAttachments] = useState<SearchResultOrigin["attachments"]>(
    origin?.attachments ?? "all",
  );
  const hasAttachments = filesOnly
    ? true
    : attachments === "all"
      ? undefined
      : attachments === "with";
  const filtered = !!dates.from || !!dates.to || attachments !== "all";
  const ready = !!term || !!authorId || filesOnly || filtered;
  const source = usePagedRows(
    (offset) => ({
      queryKey: [
        "communication",
        "search",
        term,
        conversationId,
        authorId,
        offset,
        hasAttachments,
        dates,
      ],
      queryFn: ({ signal }) =>
        messageApi.search({
          q: term,
          conversationId,
          authorId,
          offset,
          hasAttachments,
          dates,
          signal,
        }),
      enabled: ready,
    }),
    searchPageSize,
    1 + (origin?.offset ?? 0) / searchPageSize,
  );
  const items = source.data ?? [];
  const references = useReferenceCards(items);
  const titleFor = useConversationTitles(!conversationId && items.length > 0);
  const active = selectedId || origin?.message;
  const results = useActiveNavigation<HTMLUListElement>(
    items.length ? active : undefined,
    '[aria-pressed="true"]',
    "vertical",
  );
  const runSearch = () => {
    session.lastResult = undefined;
    setOrigin(undefined);
    setTerm(query.trim());
  };
  return (
    <Panel surface="plain" padded={false} className="communication-directory">
      {showHeader ? (
        <WorkspaceHeader
          title={title}
          actions={
            onClose && <BackButton iconOnly label={t("workspace.closeSearch")} onClick={onClose} />
          }
        />
      ) : (
        <h2 className="sr-only">{title}</h2>
      )}
      <div ref={observeScrollEdges} className="communication-directory-body">
        <div className="ui-pane-filters">
          <form
            className="communication-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              runSearch();
            }}
          >
            <Input
              autoFocus={!filesOnly}
              aria-label={t("searchMessages")}
              placeholder={t(
                filesOnly
                  ? "chat.filterFiles"
                  : authorId
                    ? "people.searchAuthor"
                    : conversationId
                      ? "workspace.searchInConversation"
                      : "workspace.searchAll",
              )}
              type="search"
              enterKeyHint="search"
              value={query}
              maxLength={searchQueryLimit}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              onKeyDown={(event) => {
                if (
                  event.key !== "ArrowDown" ||
                  event.nativeEvent.isComposing ||
                  query.trim() !== term
                )
                  return;
                const first = results.current?.querySelector<HTMLButtonElement>("button");
                if (first) {
                  event.preventDefault();
                  first.focus();
                }
              }}
              onChange={(event) => setQuery(event.target.value)}
            />
            <NavigationButton
              aria-label={t("chat.filters")}
              title={t("chat.filters")}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <SlidersHorizontal size={18} />
            </NavigationButton>
          </form>
          {expanded && (
            <>
              <DateRangePicker
                presets
                allowOpenEnd
                value={dates}
                onChange={(next) => {
                  setDates(next);
                  runSearch();
                }}
              />
              {!filesOnly && (
                <ChoiceGroup
                  variant="filter"
                  layout="scroll"
                  label={t("attachments")}
                  value={attachments}
                  options={[
                    { value: "all", label: t("chat.all") },
                    { value: "with", label: t("chat.withFiles") },
                    { value: "without", label: t("chat.noAttachments") },
                  ]}
                  onChange={(next) => {
                    setAttachments(next);
                    runSearch();
                  }}
                />
              )}
            </>
          )}
        </div>
        {filtered && (
          <ClearFiltersButton
            onClick={() => {
              setDates({ from: "", to: "" });
              setAttachments("all");
              runSearch();
            }}
          >
            {t("chat.clearFilters")}
          </ClearFiltersButton>
        )}
        <ReferenceCardsError source={references} />
        {!ready ? (
          <EmptyState title={t("searchHint")} />
        ) : source.isPending ? (
          <LoadingState layout="list" />
        ) : source.isError ? (
          <ErrorState error={source.error} onRetry={source.refetch} />
        ) : !items.length ? (
          <EmptyState
            title={t(
              filesOnly && !term && !filtered
                ? "chat.noFiles"
                : authorId && !term && !filtered
                  ? "people.noAuthorMessages"
                  : "chat.noMessages",
            )}
          />
        ) : (
          <SelectionList ref={results} className="communication-directory-list">
            {items.map((item) => {
              const openMessage = () => {
                session.lastResult = {
                  path: window.location.pathname + window.location.search,
                  message: item.id,
                  term,
                  dates,
                  attachments,
                  expanded,
                  offset:
                    Math.max(0, Math.ceil(items.length / searchPageSize) - 1) * searchPageSize,
                };
                onOpen(item.conversation_id, item.id);
              };
              const chat = titleFor(item.conversation_id);
              const sender = item.sender_name;
              return (
                <li key={item.id}>
                  <MessageResult
                    message={item}
                    term={term}
                    card={references.cards.get(item.id)}
                    selected={active === item.id}
                    onOpen={openMessage}
                    heading={chat || sender || t("conversation")}
                    sender={sender}
                    date={item.created_at}
                  />
                  {item.has_attachments && (
                    <RecordAttachments
                      embedded
                      expected
                      sourceType="messages"
                      sourceId={item.id}
                      sourceLabel={chat || sender || t("workspace.attachmentOnly")}
                      sourceAction={{ label: t("references.openMessage"), open: openMessage }}
                    />
                  )}
                </li>
              );
            })}
            {source.continuation.hasMore && (
              <li>
                <LoadMore {...source.continuation} />
              </li>
            )}
          </SelectionList>
        )}
      </div>
    </Panel>
  );
}
