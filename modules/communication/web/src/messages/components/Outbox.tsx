import type { MessageView, SendMessage } from "@bod/api-client";

import { sendApiV1CommunicationConversationsConversationIdMessagesPost } from "@bod/api-client/sdk.gen";
import {
  type ApiError,
  apiClient,
  apiData,
  Button,
  ErrorState,
  getCommandStatus,
  isUncertainCommandError,
  LoadingState,
  MessageBubble,
  NavigationButton,
  ProgressMeter,
  Stack,
  uploadMediaFile,
  useAuthStore,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { type InfiniteData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, RotateCcw, Undo2, X } from "lucide-react";
import { createContext, type ReactNode, useContext, useRef, useState } from "react";

import { standaloneEmojiCount } from "../emoji";
import { asContent } from "../mentions";
import { groupAudience, previewMessageAttachments } from "../queries";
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
  dispatched?: boolean;
  error?: unknown;
};

type Review = { audience?: string; attachments?: string };

function uncertainDelivery(item: Delivery) {
  return !!item.dispatched && isUncertainCommandError(item.error);
}

function stalePreview(error: unknown) {
  const failure = error as ApiError | undefined;
  return (
    failure?.status === 409 &&
    (failure.reason === "message_audience_stale" || failure.reason === "message_preview_stale")
  );
}

type OutboxApi = {
  pending: Record<string, Delivery>;
  submit: (
    conversation: string,
    thread: string,
    draft: Draft,
    audienceRevision?: string,
  ) => boolean;
  retry: (item: Delivery, review?: Review) => void;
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
        const preview = await previewMessageAttachments(conversation, { attachments, reply_to_id });
        if (!current()) return;
        if (!preview.confirmation_available) throw new Error(t("shared.denied"));
        item.approved = {
          ...message,
          attachments,
          expected_preview_revision: preview.preview_revision,
        };
      }
      item.dispatched = true;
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
      // Nejasnou odpověď ověříme přes stav příkazu stejně jako při výpadku.
      if (
        !sent.id ||
        sent.conversation_id !== conversation ||
        sent.sent_by !== useAuthStore.getState().user?.id ||
        (thread && sent.thread_root_id !== thread) ||
        (!thread && !item.draft.reply && sent.thread_root_id)
      )
        throw new Error(t("chat.receiptMismatch"));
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
        item.dispatched &&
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
        retry: (item, review) => {
          if (!stalePreview(item.error)) return void deliver(item);
          if (
            !review ||
            (item.audienceRevision && !review.audience) ||
            (item.approved && !review.attachments)
          )
            return;
          // novy prikaz az po odmitnuti puvodni revize a dalsim potvrzeni
          const command = crypto.randomUUID();
          void deliver({
            ...item,
            command,
            audienceRevision: review.audience,
            approved: item.approved && {
              ...item.approved,
              command_id: command,
              expected_preview_revision: review.attachments,
              expected_audience_revision: review.audience,
            },
          });
        },
        cancel: (item, restore) => {
          const key = draftKey(item.conversation, item.thread);
          if (active.current.has(key)) return;
          if (restore) {
            if (uncertainDelivery(item)) return;
            session.restore(key, item.draft);
          }
          finish(key);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}

function DeliveryReview({ item }: { item: Delivery }) {
  const { t } = useTranslation("communication");
  const { retry } = useOutbox();
  const groups = item.draft.mentions.flatMap(({ group }) => (group ? [group] : []));
  const audience = useQuery(groupAudience(item.conversation, groups));
  const attachments = item.approved?.attachments ?? [];
  const preview = useQuery({
    queryKey: ["communication", "delivery-preview", item.conversation, item.command],
    enabled: attachments.length > 0,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) =>
      previewMessageAttachments(
        item.conversation,
        {
          attachments,
          reply_to_id: item.approved?.reply_to_id,
        },
        signal,
      ),
  });
  const required = [...(groups.length ? [audience] : []), ...(attachments.length ? [preview] : [])];
  const refresh = () => {
    for (const query of required) void query.refetch();
  };
  const failed = required.find((query) => query.isError);
  if (failed) return <ErrorState error={failed.error} onRetry={refresh} />;
  if (required.some((query) => !query.isSuccess || query.fetchStatus !== "idle"))
    return <LoadingState />;
  if (attachments.length && !preview.data?.confirmation_available)
    return <ErrorState title={t("shared.denied")} onRetry={refresh} />;
  return (
    <Stack>
      {!!groups.length && <p>{t("notice.people", { count: audience.data?.count ?? 0 })}</p>}
      <NavigationButton size="default" aria-label={t("chat.refreshReview")} onClick={refresh}>
        <RotateCcw />
        {t("chat.refreshReview")}
      </NavigationButton>
      <Button
        variant="secondary"
        disabled={!!groups.length && !audience.data?.count}
        onClick={() =>
          retry(item, {
            audience: audience.data?.revision,
            attachments: preview.data?.preview_revision,
          })
        }
      >
        {t("chat.confirmAgain")}
      </Button>
    </Stack>
  );
}

export function PendingMessage({
  item,
  canSend,
  chat,
}: {
  item: Delivery;
  canSend: boolean;
  chat: boolean;
}) {
  const { t } = useTranslation("communication");
  const { draft } = useChatDraft(draftKey(item.conversation, item.thread));
  const empty =
    !draft.body &&
    !draft.files.length &&
    !draft.records?.length &&
    !draft.reply &&
    !draft.mentionAll;
  const { retry, cancel } = useOutbox();
  const stale = stalePreview(item.error);
  const total = item.draft.files.length;
  const attachments = [
    ...(item.draft.records ?? []).map((r) => r.title),
    ...item.draft.files.map((file) => file.name),
  ];
  const status =
    item.uploaded < total
      ? t("chat.uploading", { current: item.uploaded + 1, total })
      : t("chat.sending");
  return (
    <div className="communication-pending" role="status" data-chat={chat}>
      <MessageBubble
        variant={chat ? "bubble" : "plain"}
        own
        emojiCount={
          !attachments.length && !item.draft.reply && !item.draft.mentionAll
            ? standaloneEmojiCount(item.draft.body)
            : 0
        }
      >
        {(item.draft.body || item.draft.mentionAll) && (
          <p className="communication-message-text">
            {item.draft.mentionAll && <strong>{t("chat.everyone")} </strong>}
            {item.draft.body}
          </p>
        )}
        {attachments.length > 0 && (
          <p className="communication-delivery">{attachments.join(", ")}</p>
        )}
      </MessageBubble>
      {!item.error && (
        <div className="communication-delivery">
          <Clock3 size={15} />
          {status}
        </div>
      )}
      {!item.error && total > 1 && (
        <ProgressMeter label={status} value={item.uploaded} max={total} />
      )}
      {!!item.error && (
        <>
          <ErrorState
            title={t(
              stale ? "chat.stale" : uncertainDelivery(item) ? "chat.uncertain" : "chat.failed",
            )}
            error={stale ? undefined : item.error}
          />
          <div className="page-actions">
            {stale ? (
              canSend && <DeliveryReview item={item} />
            ) : (
              <Button variant="secondary" disabled={!canSend} onClick={() => retry(item)}>
                <RotateCcw />
                {t("chat.retry")}
              </Button>
            )}
            {!uncertainDelivery(item) && (
              <NavigationButton
                size="default"
                aria-label={t(empty ? "chat.restore" : "chat.deferAndRestore")}
                onClick={() => cancel(item, true)}
              >
                <Undo2 />
                {t(empty ? "chat.restore" : "chat.deferAndRestore")}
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
