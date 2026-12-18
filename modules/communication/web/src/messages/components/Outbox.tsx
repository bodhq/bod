import type { MessageView, SendMessage } from "@bod/api-client";

import {
  previewAttachmentsApiV1CommunicationConversationsConversationIdMessagesPreviewPost,
  sendApiV1CommunicationConversationsConversationIdMessagesPost,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  Button,
  ErrorState,
  getCommandStatus,
  isUncertainCommandError,
  NavigationButton,
  uploadMediaFile,
  useAuthStore,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { type InfiniteData, useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock3, RotateCcw, Undo2, X } from "lucide-react";
import { createContext, type ReactNode, useContext, useRef, useState } from "react";

import { asContent } from "../mentions";
import { type Draft, useChatDraft, useChatSession } from "./ChatSession";

type Delivery = {
  command: string;
  conversation: string;
  thread: string;
  draft: Draft;
  audienceRevision?: string;
  uploads: { command: string; id?: string }[];
  uploaded: number;
  approved?: SendMessage;
  error?: unknown;
};
type OutboxApi = {
  pending: Record<string, Delivery>;
  submit: (
    conversation: string,
    thread: string,
    draft: Draft,
    audienceRevision?: string,
  ) => boolean;
  retry: (item: Delivery) => void;
  cancel: (item: Delivery, restore: boolean) => void;
};
export const draftKey = (conversation: string, thread: string) =>
  thread ? `${conversation}:${thread}` : conversation;
const Context = createContext<OutboxApi | null>(null);
export function useOutbox() {
  const value = useContext(Context);
  if (!value) throw new Error("Outbox required");
  return value;
}

export function Outbox({ children }: { children: ReactNode }) {
  const session = useChatSession();
  const version = useAuthStore((state) => state.sessionVersion);
  const client = useQueryClient();
  const active = useRef(new Set<string>());
  const { t } = useTranslation("communication");
  const [pending, setPending] = useState<Record<string, Delivery>>({});
  useUnsavedChanges(Object.keys(pending).length > 0);
  function finish(key: string) {
    active.current.delete(key);
    setPending((previous) => {
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }
  function refresh(id: string) {
    void client.invalidateQueries({ queryKey: ["communication", "messages", id] });
    void client.invalidateQueries({
      queryKey: ["communication", "/api/v1/communication/conversations"],
    });
    void client.invalidateQueries({ queryKey: ["communication", "conversation", id] });
  }
  function update(item: Delivery, patch: Partial<Delivery>) {
    const key = draftKey(item.conversation, item.thread);
    setPending((prev) => ({ ...prev, [key]: { ...item, ...patch } }));
  }
  const { mutateAsync: send } = useMutation({
    retry: false,
    gcTime: 0,
    networkMode: "always",
    mutationFn: async ({ item, sessionVersion }: { item: Delivery; sessionVersion: number }) => {
      const current = () => sessionVersion === useAuthStore.getState().sessionVersion;
      const { conversation, thread, draft, uploads, command } = item;
      const ids: string[] = [];
      for (const [index, file] of draft.files.entries()) {
        if (!current()) return;
        const upload = uploads[index] ?? { command: crypto.randomUUID() };
        uploads[index] = upload;
        if (!upload.id) upload.id = (await uploadMediaFile(file, upload.command)).id;
        ids.push(upload.id);
        if (!current()) return;
        update(item, { uploaded: ids.length, error: undefined });
      }
      if (!current()) return;
      const reply_to_id = draft.reply?.id ?? (thread || null);
      const attachments: NonNullable<SendMessage["attachments"]> = [
        ...(draft.records ?? []).map((record) => record.item),
        ...ids.map((file_id) => ({ kind: "file" as const, file_id })),
      ];
      const message: SendMessage = item.approved ?? {
        command_id: command,
        body: draft.body,
        reply_to_id,
        expected_audience_revision: item.audienceRevision,
        mention_all: draft.mentionAll ?? false,
        ...asContent(draft),
      };
      if (!item.approved && attachments.length) {
        const preview = apiData(
          await previewAttachmentsApiV1CommunicationConversationsConversationIdMessagesPreviewPost({
            client: apiClient,
            path: { conversation_id: conversation },
            body: { attachments, reply_to_id },
          }),
        );
        if (!current()) return;
        if (!preview.confirmation_available) throw new Error(t("shared.denied"));
        item.approved = {
          ...message,
          attachments,
          expected_preview_revision: preview.preview_revision,
        };
      }
      return apiData(
        await sendApiV1CommunicationConversationsConversationIdMessagesPost({
          client: apiClient,
          path: { conversation_id: conversation },
          body: item.approved ?? message,
        }),
      );
    },
  });
  async function deliver(item: Delivery) {
    const { conversation, thread, uploads, command } = item;
    const key = draftKey(conversation, thread);
    if (active.current.has(key)) return;
    active.current.add(key);
    const current = () => version === useAuthStore.getState().sessionVersion;
    update(item, { error: undefined });
    try {
      const sent = await send({ item, sessionVersion: version });
      if (!current() || !sent) return;
      for (const root of new Set(["", thread])) {
        const queryKey = ["communication", "messages", conversation, root, false];
        client.setQueryData<InfiniteData<MessageView[]>>(queryKey, (cache) => {
          if (
            !cache?.pages.length ||
            cache.pages.some((page) => page.some((row) => row.id === sent.id))
          )
            return cache;
          return { ...cache, pages: [[sent, ...(cache.pages[0] ?? [])], ...cache.pages.slice(1)] };
        });
      }
      finish(key);
      refresh(conversation);
    } catch (error) {
      // pri ztrate odpovedi overime potvrzeni zapisu, stejne id zustava i pro rucni opakovani
      if (
        current() &&
        navigator.onLine &&
        isUncertainCommandError(error) &&
        uploads.every((upload) => upload.id)
      ) {
        const status = await getCommandStatus(client, command, 3500);
        if (current() && status === "committed") {
          finish(key);
          refresh(conversation);
          return;
        }
      }
      active.current.delete(key);
      if (current())
        update(item, { error, uploaded: uploads.filter((upload) => upload.id).length });
    }
  }
  return (
    <Context.Provider
      value={{
        pending,
        submit: (conversation, thread, draft, audienceRevision) => {
          const key = draftKey(conversation, thread);
          if (active.current.has(key) || pending[key]) return false;
          void deliver({
            conversation,
            thread,
            draft,
            audienceRevision,
            command: crypto.randomUUID(),
            uploaded: 0,
            uploads: draft.files.map(() => ({ command: crypto.randomUUID() })),
          });
          return true;
        },
        retry: (item) => void deliver(item),
        cancel: (item, restore) => {
          const key = draftKey(item.conversation, item.thread);
          if (active.current.has(key)) return;
          if (restore) {
            if (
              session.draft(key).records?.length ||
              session.draft(key).mentionAll ||
              session.draft(key).body ||
              session.draft(key).reply ||
              session.draft(key).files.length
            )
              return;
            session.setDraft(key, item.draft);
          }
          finish(key);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function PendingMessage({ item, canSend }: { item: Delivery; canSend: boolean }) {
  const { t } = useTranslation("communication");
  const { draft } = useChatDraft(draftKey(item.conversation, item.thread));
  const canRestore = !draft.body && !draft.files.length && !draft.reply && !draft.mentionAll;
  const { retry, cancel } = useOutbox();
  const total = item.draft.files.length;
  return (
    <div className="communication-pending" role="status">
      {!item.error && (
        <div className="communication-delivery">
          <Clock3 size={15} />
          {item.uploaded < total
            ? t("chat.uploading", { current: item.uploaded + 1, total })
            : t("chat.sending")}
        </div>
      )}
      <p className="communication-message-text">
        {item.draft.mentionAll && <strong>{t("chat.everyone")} </strong>}
        {item.draft.records?.map((r) => r.title).join(", ")}{" "}
        {item.draft.body || item.draft.files.map((file) => file.name).join(", ")}
      </p>
      {!!item.error && (
        <>
          <ErrorState
            title={t(isUncertainCommandError(item.error) ? "chat.uncertain" : "chat.failed")}
            error={item.error}
          />
          <div className="page-actions">
            <Button variant="secondary" disabled={!canSend} onClick={() => retry(item)}>
              <RotateCcw />
              {t("chat.retry")}
            </Button>
            {canRestore && !isUncertainCommandError(item.error) && (
              <NavigationButton
                size="default"
                aria-label={t("chat.restore")}
                onClick={() => cancel(item, true)}
              >
                <Undo2 />
                {t("chat.restore")}
              </NavigationButton>
            )}
            <NavigationButton
              aria-label={t("chat.discard")}
              title={t("chat.discard")}
              onClick={() => cancel(item, false)}
            >
              <X />
            </NavigationButton>
          </div>
        </>
      )}
    </div>
  );
}
