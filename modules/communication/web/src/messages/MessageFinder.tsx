import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { messageApi, useSavedMessages } from "./api";

export function MessageFinder({
  saved,
  onOpen,
}: {
  saved: boolean;
  onOpen: (conversationId: string, messageId: string) => void;
}) {
  const { t } = useTranslation("communication");
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [offset, setOffset] = useState(0);
  const bookmarks = useSavedMessages(saved);
  const search = useQuery({
    queryKey: ["communication", "search", term, offset],
    queryFn: ({ signal }) => messageApi.search(term, "", offset, signal),
    enabled: !saved && !!term,
  });
  const source = saved ? bookmarks : search;
  const items = source.data ?? [];
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t(saved ? "savedMessages" : "searchMessages")} />
      {!saved && (
        <form
          className="ui-stack"
          onSubmit={(event) => {
            event.preventDefault();
            setTerm(query.trim());
            setOffset(0);
          }}
        >
          <Input
            label={t("searchMessages")}
            type="search"
            value={query}
            maxLength={200}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={!query.trim()}>
            {t("searchMessages")}
          </Button>
        </form>
      )}
      {!saved && !term ? (
        <EmptyState title={t("searchHint")} />
      ) : source.isPending ? (
        <LoadingState />
      ) : source.isError ? (
        <ErrorState error={source.error} onRetry={source.refetch} />
      ) : !items.length ? (
        <EmptyState title={t("noMatches")} />
      ) : (
        <ul className="ui-plain-list">
          {items.map((item) => (
            <RecordRow
              key={item.id}
              title={"sender_name" in item ? item.sender_name : t("savedMessage")}
              actions={
                <Button variant="secondary" onClick={() => onOpen(item.conversation_id, item.id)}>
                  {t("open")}
                </Button>
              }
            >
              <p>{"deleted_at" in item && item.deleted_at ? t("removedMessage") : item.body}</p>
              <DateText value={"saved_at" in item ? item.saved_at : item.created_at} includeTime />
            </RecordRow>
          ))}
        </ul>
      )}
      <Pagination
        offset={saved ? bookmarks.offset : offset}
        count={items.length}
        pending={source.isFetching}
        onChange={saved ? bookmarks.setOffset : setOffset}
      />
    </Panel>
  );
}
