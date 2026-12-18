import type { MessageView, ReferenceCard } from "@bod/api-client";
import type { ComponentType, ReactNode } from "react";

import { referenceCardsApiV1CommunicationReferencesCardsGet } from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  Dialog,
  ErrorState,
  Link,
  LoadingState,
  NavigationLink,
  RecordAttachments,
  useAuthUser,
  useExtension,
  useRouter,
  useTranslation,
} from "@bod/core";
import { useQueries, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, MessagesSquare } from "lucide-react";
import { createContext, useContext } from "react";

import { referenceQueries } from "../api";
import { eventLabel } from "../event-label";
import { recordIcons } from "../record-icons";
import { SourceDetails } from "./SourceDetails";

const Cards = createContext<{
  cards: ReadonlyMap<string, ReferenceCard>;
  error: unknown;
  retry: () => void;
}>({ cards: new Map(), error: null, retry: () => {} });

export function useReferenceCards(
  messages: readonly Pick<MessageView, "id" | "deleted_at" | "kind">[],
) {
  const ids = messages
    .filter((message) => !message.deleted_at && message.kind !== "user")
    .map((message) => message.id);
  const batches: string[][] = [];
  for (let offset = 0; offset < ids.length; offset += 100)
    batches.push(ids.slice(offset, offset + 100));
  const queries = useQueries({
    queries: batches.map((batch) => ({
      queryKey: ["communication", "reference-cards", batch],
      gcTime: 0,
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        apiData(
          await referenceCardsApiV1CommunicationReferencesCardsGet({
            client: apiClient,
            signal,
            query: { message_ids: batch },
          }),
        ),
    })),
  });
  const cards = new Map(
    queries.flatMap((query) =>
      query.error
        ? []
        : (query.data ?? [])
            .filter((card) => card.available)
            .map((card) => [card.message_id, card] as const),
    ),
  );
  const failed = queries.find((query) => query.error);
  return {
    cards,
    pending: queries.some((query) => query.isPending),
    error: failed?.error ?? null,
    retry: () => {
      void Promise.all(queries.filter((query) => query.error).map((query) => query.refetch()));
    },
  };
}

export function ReferenceCards({
  messages,
  children,
}: {
  messages: MessageView[];
  children: ReactNode;
}) {
  const state = useReferenceCards(messages);
  return <Cards.Provider value={state}>{children}</Cards.Provider>;
}

export function ReferenceCardsError({ source }: { source?: ReturnType<typeof useReferenceCards> }) {
  const context = useContext(Cards);
  const state = source ?? context;
  return state.error ? <ErrorState error={state.error} onRetry={state.retry} /> : null;
}

export function useMessageReference(id: string) {
  return useContext(Cards).cards.get(id);
}

export function useReferenceTypes() {
  const { t } = useTranslation("communication");
  const label = {
    student_grades: t("references.gradeType"),
    absence_excuse_requests: t("references.excuseType"),
    activity_versions: t("references.activityType"),
    school_forms: t("references.formType"),
    form_versions: t("references.formType"),
    school_assignments: t("references.assignmentType"),
    lesson_occurrences: t("references.lessonType"),
    lesson_changes: t("references.changeType"),
    classbook_entries: t("references.entryType"),
  };
  return label;
}

export function useReferenceTarget(card?: ReferenceCard) {
  const user = useAuthUser();
  const link = useExtension<(id: string, role?: string | null) => string>(
    `records.link.${card?.source_type ?? ""}`,
  );
  const href =
    card?.available && card.source_id && card.allowed_actions?.includes("open")
      ? link?.(card.source_id, user?.active_context ?? user?.active_role)
      : undefined;
  return href?.startsWith("/app/") ? href : undefined;
}

export function RecordPreview({ card, children }: { card: ReferenceCard; children: ReactNode }) {
  const Preview = useExtension<ComponentType<{ sourceId: string; children: ReactNode }>>(
    `records.preview.${card.source_type ?? ""}`,
  );
  return Preview &&
    card.available &&
    card.source_id &&
    card.allowed_actions?.includes("open") &&
    card.status === "published" ? (
    <Preview sourceId={card.source_id}>{children}</Preview>
  ) : (
    children
  );
}

export function MessageReference({
  message,
  editing,
  children,
}: {
  message: MessageView;
  editing: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation("communication");
  const { id } = message;
  const card = useMessageReference(id);
  const router = useRouter();
  const label = useReferenceTypes();
  const target = useReferenceTarget(card);
  const event = eventLabel(message);
  if (message.deleted_at) return children;
  if (message.kind === "user" && message.attachments?.some((item) => item.kind === "reference"))
    return (
      <>
        {children}
        {message.attachments
          .filter((item) => item.kind === "reference")
          .map((item) => (
            <AttachedRecord key={item.id} item={item} />
          ))}
      </>
    );
  if (!card) return event && !editing ? <span>{t(event)}</span> : children;
  // samostatny odkaz nema vlastni text, pri uprave vzdy zachovame doplneny popis
  const generated =
    !editing &&
    (message.kind !== "system_post" || !!event) &&
    !message.updated_at &&
    !message.content?.length &&
    !message.mention_all &&
    !message.reply_to_id &&
    !message.mention_user_ids?.length;
  const Icon = card.source_type ? recordIcons[card.source_type] : MessagesSquare;
  const type = card.source_type ? label[card.source_type] : t("references.record");
  const title = card.display_title || card.title || type;
  const summary = (
    <RecordPreview card={card}>
      <Icon aria-hidden="true" size={21} />
      <span className="communication-record-copy">
        {!generated && title !== type && <small>{type}</small>}
        <strong>{title}</strong>
        <SourceDetails title={title} context={card.context} />
      </span>
    </RecordPreview>
  );
  return (
    <>
      {!generated && children}
      {generated && (
        <div className="communication-record-kind">
          <Icon size={16} aria-hidden="true" />
          {event ? t(event) : type}
        </div>
      )}
      <div className="communication-record">
        <div className="communication-record-heading">
          {target ? (
            <NavigationLink href={target} title={t("references.openRecord")}>
              {summary}
              <span className="sr-only"> {t("references.openRecord")}</span>
              <ArrowUpRight aria-hidden="true" size={17} />
            </NavigationLink>
          ) : (
            <div>{summary}</div>
          )}
        </div>
        {card.source_id && card.source_type && card.allowed_actions?.includes("open") && (
          <RecordAttachments
            embedded
            sourceType={card.source_type}
            sourceId={card.source_id}
            sourceLabel={title}
            sourceAction={
              target
                ? { label: t("references.openRecord"), open: () => router.push(target) }
                : undefined
            }
          />
        )}
      </div>
    </>
  );
}

export function ReferenceOrigin({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("communication");
  const query = useQuery(referenceQueries.system(id));
  return (
    <Dialog open title={t("references.origin")} onClose={onClose} showCancel>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <p>
          {t(
            query.data === null
              ? "references.manualOrigin"
              : query.data?.available
                ? "references.systemOrigin"
                : "references.unavailable",
          )}
        </p>
      )}
    </Dialog>
  );
}
function AttachedRecord({ item }: { item: NonNullable<MessageView["attachments"]>[number] }) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const resolve = useExtension<(id: string, role?: string | null) => string>(
    `records.link.${item.source_type ?? ""}`,
  );
  if (!item.available || !item.card || !item.source_id || !item.source_type)
    return <small>{t("references.unavailable")}</small>;
  const href = resolve?.(item.source_id, user?.active_context ?? user?.active_role);
  const Icon = recordIcons[item.source_type] ?? MessagesSquare;
  return (
    <div className="communication-result-record">
      <Icon size={18} />
      <span className="communication-record-copy">
        {href?.startsWith("/app/") ? (
          <Link className="ui-link" href={href}>
            {item.card.display_title}
          </Link>
        ) : (
          <strong>{item.card.display_title}</strong>
        )}
        <SourceDetails title={item.card.display_title} context={item.card.context} />
      </span>
    </div>
  );
}
