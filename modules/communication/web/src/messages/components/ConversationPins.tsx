import type { ConversationView } from "@bod/api-client";

import {
  AsyncList,
  EmptyState,
  LoadMore,
  observeScrollEdges,
  queryContent,
  RecordRow,
  useTranslation,
} from "@bod/core";

import { useMembers, useMessages } from "../../conversations/api";
import { ReferenceCardsError, useReferenceCards } from "../../references/components/ReferenceCards";
import { MessageResult } from "./MessageResult";

export function ConversationPins({
  conversation,
  onOpen,
  selectedId = "",
}: {
  conversation: ConversationView;
  onOpen: (id: string) => void;
  selectedId?: string;
}) {
  const { t } = useTranslation("communication");
  const messages = useMessages(conversation.id, "", true);
  const members = useMembers(conversation.id);
  const items = messages.data?.pages.flat() ?? [];
  const references = useReferenceCards(items);
  return (
    <div ref={observeScrollEdges} className="communication-directory-body">
      <ReferenceCardsError source={references} />
      <div ref={observeScrollEdges} className="communication-directory-list">
        <AsyncList
          state={queryContent(messages, () => items)}
          onRetry={() => messages.refetch()}
          label={t("pinnedMessages")}
          empty={<EmptyState title={t("noPinnedMessages")} />}
          getKey={(message) => message.id}
          layout="selection"
        >
          {(item) =>
            item.status === "loading" ? (
              <RecordRow pending />
            ) : (
              <li>
                <MessageResult
                  message={item.data}
                  card={references.cards.get(item.data.id)}
                  selected={selectedId === item.data.id}
                  onOpen={() => onOpen(item.data.id)}
                  heading={
                    members.data?.find((member) => member.user_id === item.data.sent_by)?.name ??
                    t("unknownPerson")
                  }
                  date={item.data.created_at}
                />
              </li>
            )
          }
        </AsyncList>
        <LoadMore
          loaded={messages.data?.pages.length ?? 0}
          hasMore={messages.hasNextPage}
          failed={messages.isFetchNextPageError}
          pending={messages.isFetching}
          onLoad={() => void messages.fetchNextPage({ cancelRefetch: false })}
        />
      </div>
    </div>
  );
}
