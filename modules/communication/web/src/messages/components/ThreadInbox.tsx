import {
  ChoiceGroup,
  CountIndicator,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  observeScrollEdges,
  SelectionButton,
  SelectionList,
  useTranslation,
} from "@bod/core";
import { MessagesSquare } from "lucide-react";
import { useState } from "react";

import { usePersonalThreads } from "../queries";

type Props = { open: (conversation: string, thread: string) => void };

export function ThreadInbox({ open }: Props) {
  const { t } = useTranslation("communication");
  const [show, setShow] = useState(false);
  return (
    <>
      <NavigationButton
        title={t("myThreads")}
        aria-label={t("myThreads")}
        onClick={() => setShow(true)}
      >
        <MessagesSquare size={18} />
      </NavigationButton>
      {show && (
        <Dialog open title={t("myThreads")} onClose={() => setShow(false)}>
          <Threads
            open={(id, root) => {
              setShow(false);
              open(id, root);
            }}
          />
        </Dialog>
      )}
    </>
  );
}

function Threads({ open }: Props) {
  const { t } = useTranslation("communication");
  const [scope, setScope] = useState("all");
  const list = usePersonalThreads(scope);
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <ChoiceGroup
        variant="filter"
        layout="wrap"
        stretch
        label={t("myThreads")}
        value={scope}
        onChange={setScope}
        options={[
          { value: "all", label: t("chat.all") },
          { value: "following", label: t("myFollowing") },
          { value: "unread", label: t("unreadThreads") },
        ]}
      />
      <div key={scope} ref={observeScrollEdges} className="communication-filter-results">
        {list.isPending ? (
          <LoadingState layout="list" />
        ) : list.isError && !list.data ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : !items.length ? (
          <EmptyState title={t("noThreads")} />
        ) : (
          <SelectionList>
            {items.map((row) => (
              <li key={row.root_id}>
                <SelectionButton
                  variant="list"
                  selected={false}
                  onClick={() => open(row.conversation_id, row.root_id)}
                >
                  <span className="communication-conversation-copy">
                    <strong>{row.channel_name || t("threadChat")}</strong>
                    <DateText value={row.last_activity} includeTime />
                  </span>
                  <CountIndicator
                    count={row.unread_count}
                    label={t("chat.threadUnread", { count: row.unread_count })}
                  />
                </SelectionButton>
              </li>
            ))}
          </SelectionList>
        )}
        <LoadMore
          loaded={items.length}
          hasMore={list.hasNextPage}
          pending={list.isFetching}
          failed={list.isFetchNextPageError}
          onLoad={() => void list.fetchNextPage({ cancelRefetch: false })}
        />
      </div>
    </>
  );
}
