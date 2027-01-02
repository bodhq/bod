import type { MessageView } from "@bod/api-client";
import type { People } from "../mentions";

import {
  Button,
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
  Stack,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ClipboardCheck } from "lucide-react";
import { useState } from "react";

import {
  acknowledgements,
  useAcknowledge,
  type usePendingNotices,
  useReceiptPages,
} from "../queries";

export function PendingNotices({
  open,
  pending,
}: {
  pending: ReturnType<typeof usePendingNotices>;
  open: (conversation: string, message: string) => void;
}) {
  const { t } = useTranslation("communication");
  const [expanded, setExpanded] = useState(false);
  const items = pending.data?.pages.flatMap((page) => page.items) ?? [];
  if (pending.isError && !pending.isFetchNextPageError)
    return (
      <ErrorState title={t("notice.pending")} error={pending.error} onRetry={pending.refetch} />
    );
  if (!items.length) return null;
  return (
    <section className="communication-chat-group communication-notices">
      <NavigationButton
        disclosure
        size="default"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <ClipboardCheck size={17} />
        <span>{t("notice.pending")}</span>
        <CountIndicator count={items.length} hasMore={pending.hasNextPage} />
        <ChevronDown size={16} aria-hidden="true" />
      </NavigationButton>
      {expanded && (
        <>
          <SelectionList>
            {items.map((row) => (
              <li key={row.message_id}>
                <SelectionButton
                  variant="list"
                  selected={false}
                  onClick={() => open(row.conversation_id, row.message_id)}
                >
                  <span className="communication-conversation-copy">
                    <strong>{row.title}</strong>
                    <DateText value={row.created_at} includeTime />
                  </span>
                </SelectionButton>
              </li>
            ))}
          </SelectionList>
          <LoadMore
            loaded={pending.data?.pages.length ?? 0}
            hasMore={pending.hasNextPage}
            failed={pending.isFetchNextPageError}
            pending={pending.isFetching}
            onLoad={() => void pending.fetchNextPage({ cancelRefetch: false })}
          />
        </>
      )}
    </section>
  );
}

export function MessageAcknowledgement({
  message,
  own,
  people,
}: {
  message: MessageView;
  own: boolean;
  people: People;
}) {
  const { t } = useTranslation("communication");
  const [show, setShow] = useState(false);
  const ack = useAcknowledge(message.id);
  const [mode, setMode] = useState("pages");
  const paged = mode === "pages";
  const pages = useReceiptPages(message.id, show && own && paged);
  const first = pages.data?.pages[0];
  const recipients = pages.data?.pages.flatMap((page) => page.items) ?? [];
  const receipts = useQuery({ ...acknowledgements(message.id), enabled: show && own && !paged });
  const entries = Object.entries(receipts.data ?? {});
  return (
    <>
      {message.acknowledgement_required &&
        (message.acknowledged || ack.isSuccess ? (
          <small role="status">{t("notice.done")}</small>
        ) : (
          <div className="page-actions">
            <Button size="sm" isLoading={ack.isPending} onClick={() => ack.mutate()}>
              <Check size={15} />
              {t("notice.confirm")}
            </Button>
            {ack.isError && <ErrorState error={ack.error} />}
          </div>
        ))}
      {own && (
        <NavigationButton
          size="default"
          aria-label={t("notice.receipts")}
          onClick={() => setShow(true)}
        >
          <ClipboardCheck size={17} />
          {t("notice.receipts")}
        </NavigationButton>
      )}
      {show && own && (
        <Dialog open title={t("notice.receipts")} showCancel onClose={() => setShow(false)}>
          <Stack spacing="compact">
            <ChoiceGroup
              variant="filter"
              layout="wrap"
              stretch
              label={t("notice.receipts")}
              value={mode}
              onChange={setMode}
              options={[
                { value: "pages", label: t("byPage") },
                { value: "pending", label: t("pendingFirst") },
              ]}
            />
            <div key={mode} ref={observeScrollEdges} className="communication-filter-results">
              {paged ? (
                pages.isPending ? (
                  <LoadingState layout="list" />
                ) : !first ? (
                  <ErrorState error={pages.error} onRetry={pages.refetch} />
                ) : !first.total ? (
                  <EmptyState title={t("notice.none")} />
                ) : (
                  <Stack>
                    <strong>
                      {t("notice.count", { count: first.confirmed, total: first.total })}
                    </strong>
                    <ul className="ui-plain-list ui-stack">
                      {recipients.map((row) => (
                        <li key={row.user_id}>
                          <strong>{row.display_label}</strong>{" "}
                          {row.confirmed_at ? (
                            <DateText value={row.confirmed_at} includeTime />
                          ) : (
                            t("notice.waiting")
                          )}
                        </li>
                      ))}
                    </ul>
                    <LoadMore
                      loaded={recipients.length}
                      hasMore={pages.hasNextPage}
                      pending={pages.isFetching}
                      failed={pages.isFetchNextPageError}
                      onLoad={() => void pages.fetchNextPage({ cancelRefetch: false })}
                    />
                  </Stack>
                )
              ) : receipts.isPending ? (
                <LoadingState layout="list" />
              ) : receipts.isError ? (
                <ErrorState error={receipts.error} onRetry={receipts.refetch} />
              ) : !entries.length ? (
                <EmptyState title={t("notice.none")} />
              ) : (
                <Stack>
                  <strong>
                    {t("notice.count", {
                      count: entries.filter(([, date]) => date).length,
                      total: entries.length,
                    })}
                  </strong>
                  <ul className="ui-plain-list ui-stack">
                    {entries
                      .sort((a, b) => Number(!!a[1]) - Number(!!b[1]))
                      .map(([id, date]) => (
                        <li key={id}>
                          <strong>
                            {people.get(id)?.display_label ??
                              people.get(id)?.name ??
                              t("unknownPerson")}
                          </strong>{" "}
                          {date ? <DateText value={date} includeTime /> : t("notice.waiting")}
                        </li>
                      ))}
                  </ul>
                </Stack>
              )}
            </div>
          </Stack>
        </Dialog>
      )}
    </>
  );
}
