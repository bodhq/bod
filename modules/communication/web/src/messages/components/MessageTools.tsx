import type { MessageView } from "@bod/api-client";

import {
  ActionDropdown,
  ActionMenu,
  AttachmentDialog,
  CommandForm,
  CopyMenuAction,
  DateText,
  DetailSection,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  MenuAction,
  NavigationButton,
  Textarea,
  TextContent,
  useConfirm,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  EyeOff,
  History,
  Info,
  MessagesSquare,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Pin,
  Reply,
  Trash2,
} from "lucide-react";
import { useState } from "react";

import { ReferenceOrigin, useMessageReference } from "../../references/components/ReferenceCards";
import { type useMessageActions, useMessageHistory } from "../api";
import { moderationReasonLimit } from "../limits";
import { ReactionTools, type useMessageReactions } from "./MessageReactions";

export function MessageTools({
  message,
  actions,
  reactions,
  own,
  canWrite,
  canPin,
  canModerate,
  onReply,
  onRelated,
  replyInChat,
  onEdit,
}: {
  message: MessageView;
  actions: ReturnType<typeof useMessageActions>;
  reactions: ReturnType<typeof useMessageReactions>;
  own: boolean;
  canWrite: boolean;
  canPin: boolean;
  canModerate: boolean;
  onReply?: () => void;
  onRelated?: () => void;
  replyInChat: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation("communication");
  const replyLabel = t(replyInChat ? "replyInChat" : "reply");
  const confirm = useConfirm();
  const can = usePermissions();
  const client = useQueryClient();
  const [files, setFiles] = useState(false);
  const [moderation, moderate] = useState<{ revision: string; reason: string }>();
  const reference = useMessageReference(message.id);
  const [origin, setOrigin] = useState(false);
  const manageFiles =
    own &&
    canWrite &&
    !message.deleted_at &&
    can("profile.self.read") &&
    can("profile.self.update");
  const [history, setHistory] = useState(false);
  return (
    <>
      <ActionMenu
        label={t("messageActions")}
        orientation="horizontal"
        compact
        className="communication-message-tools"
      >
        {canWrite && !message.deleted_at && onReply && (
          <NavigationButton
            className="communication-quick-action"
            aria-label={replyLabel}
            title={replyLabel}
            onClick={onReply}
          >
            <Reply size={18} />
          </NavigationButton>
        )}
        {canWrite && !message.deleted_at && <ReactionTools controls={reactions} />}
        <ActionDropdown
          contextual
          triggerRef={reactions.menuTrigger}
          lazy
          align="end"
          label={t("messageActions")}
          trigger={(props) => (
            <NavigationButton
              {...props}
              aria-label={t("messageActions")}
              title={t("messageActions")}
            >
              <MoreHorizontal size={18} />
            </NavigationButton>
          )}
        >
          {(close) => (
            <>
              {canWrite && !message.deleted_at && (
                <div className="communication-menu-reactions">
                  <ReactionTools controls={reactions} onChoose={close} />
                </div>
              )}
              {canWrite && !message.deleted_at && onReply && (
                <MenuAction
                  className="communication-touch-action"
                  aria-label={replyLabel}
                  onClick={() => {
                    close();
                    onReply();
                  }}
                >
                  <Reply size={18} />
                  {replyLabel}
                </MenuAction>
              )}
              {message.body && !message.deleted_at && (
                <CopyMenuAction label={t("copyMessage")} text={message.body} close={close} />
              )}
              {onRelated && (
                <MenuAction
                  size="default"
                  aria-label={t("relatedReplies")}
                  onClick={() => {
                    close();
                    onRelated();
                  }}
                >
                  <MessagesSquare size={18} />
                  {t("relatedReplies")}
                </MenuAction>
              )}
              <MenuAction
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
              </MenuAction>
              {canPin && !message.deleted_at && (
                <MenuAction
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
                </MenuAction>
              )}
              {own && canWrite && !message.deleted_at && !!message.revision && (
                <MenuAction
                  size="default"
                  aria-label={t("editMessage")}
                  onClick={() => {
                    close();
                    onEdit();
                  }}
                >
                  <Pencil size={18} />
                  {t("editMessage")}
                </MenuAction>
              )}
              {reference && !message.deleted_at && (
                <MenuAction
                  aria-label={t("references.origin")}
                  onClick={() => {
                    close();
                    setOrigin(true);
                  }}
                >
                  <Info size={18} />
                  {t("references.origin")}
                </MenuAction>
              )}
              {manageFiles && (
                <MenuAction
                  size="default"
                  aria-label={t("attachments")}
                  onClick={() => {
                    close();
                    setFiles(true);
                  }}
                >
                  <Paperclip size={18} />
                  {t("attachments")}
                </MenuAction>
              )}
              {own && (
                <MenuAction
                  size="default"
                  aria-label={t("messageHistory")}
                  onClick={() => {
                    close();
                    setHistory(true);
                  }}
                >
                  <History size={18} />
                  {t("messageHistory")}
                </MenuAction>
              )}
              {own && canWrite && !message.deleted_at && !!message.revision && (
                <MenuAction
                  tone="danger"
                  aria-label={t("removeMessage")}
                  onClick={() => {
                    close();
                    confirm({
                      title: t("removeMessage"),
                      description: t("removeMessageHint"),
                      confirmLabel: t("removeMessage"),
                      destructive: true,
                      feedback: "removed",
                      onConfirm: () =>
                        actions.remove(message.id, {
                          expected_revision: message.revision as string,
                        }),
                    });
                  }}
                >
                  <Trash2 size={18} />
                  {t("removeMessage")}
                </MenuAction>
              )}
              {canModerate && !own && !message.deleted_at && message.revision && (
                <MenuAction
                  aria-label={t("notice.hide")}
                  onClick={() => {
                    close();
                    moderate({ revision: message.revision ?? "", reason: "" });
                  }}
                >
                  <EyeOff size={17} />
                  {t("notice.hide")}
                </MenuAction>
              )}
            </>
          )}
        </ActionDropdown>
      </ActionMenu>
      {moderation && canModerate && !message.deleted_at && (
        <CommandForm
          presentation="dialog"
          title={t("notice.hide")}
          values={moderation}
          onClose={() => moderate(undefined)}
          disabled={!moderation.reason.trim()}
          submitLabel={t("notice.hide")}
          submitTone="danger"
          onSubmit={() =>
            actions.hide(message.id, {
              expected_revision: moderation.revision,
              reason: moderation.reason.trim(),
            })
          }
        >
          <Textarea
            required
            label={t("notice.reason")}
            maxLength={moderationReasonLimit}
            value={moderation.reason}
            onChange={(event) => moderate({ ...moderation, reason: event.target.value })}
          />
        </CommandForm>
      )}
      {origin && reference && !message.deleted_at && (
        <ReferenceOrigin id={message.id} onClose={() => setOrigin(false)} />
      )}
      {files && manageFiles && (
        <AttachmentDialog
          editable
          sourceType="messages"
          keepLastHint={message.body.trim() ? undefined : t("keepLastFile")}
          sourceId={message.id}
          onClose={() => setFiles(false)}
          onChange={() => {
            void client.invalidateQueries({
              queryKey: ["communication", "messages", message.conversation_id],
            });
            void client.invalidateQueries({
              queryKey: ["communication", "message-context", message.id],
            });
            void client.invalidateQueries({ queryKey: ["communication", "search"] });
          }}
        />
      )}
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
              <TextContent linkify>{item.previous_body}</TextContent>
            </DetailSection>
          ))}
          <LoadMore {...query.continuation} />
        </>
      )}
    </Dialog>
  );
}
