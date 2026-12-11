import type { MessageView } from "@bod/api-client";

import {
  DateText,
  DetailSection,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  Popover,
  TextContent,
  useConfirm,
  useTranslation,
} from "@bod/core";
import {
  Bookmark,
  History,
  MoreHorizontal,
  Pencil,
  Pin,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { useMessageActions, useMessageHistory } from "./api";

const reactions = ["👍", "❤️", "🎉", "😂", "👀"];
export function MessageTools({
  message,
  own,
  canWrite,
  canPin,
  onReply,
  onEdit,
}: {
  message: MessageView;
  own: boolean;
  canWrite: boolean;
  canPin: boolean;
  onReply: () => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation("communication");
  const actions = useMessageActions();
  const confirm = useConfirm();
  const [history, setHistory] = useState(false);
  return (
    <>
      <span className="communication-message-tools">
        {canWrite && !message.deleted_at && (
          <>
            <NavigationButton aria-label={t("reply")} onClick={onReply}>
              <Reply size={18} />
            </NavigationButton>
            <Popover
              label={t("reactions")}
              trigger={(props) => (
                <NavigationButton {...props} aria-label={t("addReaction")}>
                  <SmilePlus size={18} />
                </NavigationButton>
              )}
            >
              {(close) => (
                <div className="page-actions">
                  {reactions.map((emoji) => (
                    <NavigationButton
                      key={emoji}
                      aria-label={t("reactWith", { emoji })}
                      disabled={actions.isPending}
                      onClick={() => {
                        void actions
                          .react(message.id, {
                            emoji,
                            active: !message.reactions?.some(
                              (item) => item.emoji === emoji && item.mine,
                            ),
                          })
                          .then(close)
                          .catch(() => {});
                      }}
                    >
                      {emoji}
                    </NavigationButton>
                  ))}
                </div>
              )}
            </Popover>
          </>
        )}
        <Popover
          label={t("messageActions")}
          trigger={(props) => (
            <NavigationButton {...props} aria-label={t("messageActions")}>
              <MoreHorizontal size={18} />
            </NavigationButton>
          )}
        >
          {(close) => (
            <div className="ui-stack">
              <NavigationButton
                size="default"
                aria-label={t(message.bookmarked ? "unsaveMessage" : "saveMessage")}
                disabled={actions.isPending || (!!message.deleted_at && !message.bookmarked)}
                onClick={() => {
                  void actions
                    .mark(message.id, "save", { active: !message.bookmarked })
                    .then(close)
                    .catch(() => {});
                }}
              >
                <Bookmark size={18} />
                {t(message.bookmarked ? "unsaveMessage" : "saveMessage")}
              </NavigationButton>
              {canPin && !message.deleted_at && (
                <NavigationButton
                  size="default"
                  aria-label={t(message.pinned ? "unpinMessage" : "pinMessage")}
                  disabled={actions.isPending}
                  onClick={() => {
                    void actions
                      .mark(message.id, "pin", { active: !message.pinned })
                      .then(close)
                      .catch(() => {});
                  }}
                >
                  <Pin size={18} />
                  {t(message.pinned ? "unpinMessage" : "pinMessage")}
                </NavigationButton>
              )}
              {own && canWrite && !message.deleted_at && !!message.revision && (
                <>
                  <NavigationButton
                    size="default"
                    aria-label={t("editMessage")}
                    onClick={() => {
                      close();
                      onEdit();
                    }}
                  >
                    <Pencil size={18} />
                    {t("editMessage")}
                  </NavigationButton>
                  <NavigationButton
                    size="default"
                    aria-label={t("removeMessage")}
                    onClick={() => {
                      close();
                      confirm({
                        title: t("removeMessage"),
                        description: t("removeMessageHint"),
                        confirmLabel: t("removeMessage"),
                        destructive: true,
                        onConfirm: () =>
                          actions.remove(message.id, {
                            expected_revision: message.revision as string,
                          }),
                      });
                    }}
                  >
                    <Trash2 size={18} />
                    {t("removeMessage")}
                  </NavigationButton>
                </>
              )}
              {own && (
                <NavigationButton
                  size="default"
                  aria-label={t("messageHistory")}
                  onClick={() => {
                    close();
                    setHistory(true);
                  }}
                >
                  <History size={18} />
                  {t("messageHistory")}
                </NavigationButton>
              )}
              {actions.isError && <ErrorState error={actions.error} />}
            </div>
          )}
        </Popover>
      </span>
      {actions.isError && <ErrorState error={actions.error} />}
      {history && <MessageHistory id={message.id} onClose={() => setHistory(false)} />}
    </>
  );
}
function MessageHistory({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("communication");
  const query = useMessageHistory(id, true);
  return (
    <Dialog open title={t("messageHistory")} onClose={onClose} showCancel>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !query.data?.length ? (
        <EmptyState title={t("empty")} />
      ) : (
        <>
          {query.data.map((item) => (
            <DetailSection
              key={item.id}
              title={t(item.action === "delete" ? "removedMessage" : "editedMessage")}
            >
              <DateText value={item.created_at} includeTime />
              <TextContent>{item.previous_body}</TextContent>
            </DetailSection>
          ))}
          <Pagination
            offset={query.offset}
            count={query.data.length}
            pending={query.isFetching}
            onChange={query.setOffset}
          />
        </>
      )}
    </Dialog>
  );
}
