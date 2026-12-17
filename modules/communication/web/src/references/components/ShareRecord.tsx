import type { ConversationView, ReferencePreviewInput, ReferenceReceipt } from "@bod/api-client";
import type { ApiError, RecordShareProps } from "@bod/core";
import type { ReactNode } from "react";

import { zReferencePreviewInput } from "@bod/api-client/zod.gen";
import {
  Button,
  ButtonLink,
  ChoiceGroup,
  CommandForm,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  RecordSourceSelect,
  toast,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessagesSquare, ShieldCheck, ShieldX } from "lucide-react";
import { useState } from "react";

import { conversationTitle } from "../../conversations/api";
import { referenceQueries, useReferenceActions } from "../api";
import { useSharePreview } from "../hooks/useSharePreview";
import { ChannelAnnouncement } from "./ChannelAnnouncement";
import { SourceDetails } from "./SourceDetails";

function denialLabel(reason: unknown) {
  switch (reason) {
    case "system_post_author_forbidden":
      return "references.authorOnly";
    case "system_post_source_not_published":
      return "references.notPublished";
    case "system_post_audience_mismatch":
      return "references.audienceMismatch";
    case "reference_source_unavailable":
    case "system_post_source_module_unavailable":
      return "references.unavailable";
    default:
      return "references.denied";
  }
}

export function ShareRecord(props: RecordShareProps) {
  const { t } = useTranslation("communication");
  const can = usePermissions();
  const allowed = can("communication.use");
  const [open, setOpen] = useState(false);
  const parsed = zReferencePreviewInput.shape.source_type.safeParse(props.sourceType);
  if (!allowed || !parsed.success) return null;
  if (props.sourceType === "lesson_changes")
    return can("timetable.edit") || can("timetable.substitute") ? (
      <ChannelAnnouncement sourceId={props.sourceId} title={props.title} lesson />
    ) : null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("references.share")}
      </Button>
      {props.sourceType === "school_assignments" &&
        props.isOwner &&
        props.status === "published" &&
        can("assignments.write") && (
          <ChannelAnnouncement sourceId={props.sourceId} title={props.title} lesson={false} />
        )}
      {open && <ShareDialog {...props} type={parsed.data} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ShareDialog({
  type,
  sourceId,
  title,
  status,
  isOwner,
  onClose,
  target,
  children,
}: RecordShareProps & {
  type: ReferencePreviewInput["source_type"];
  onClose: () => void;
  target?: { conversationId: string; label: string; pending: boolean };
  children?: ReactNode;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const can = usePermissions();
  const client = useQueryClient();
  const current = target
    ? client.getQueryData<ConversationView>([
        "communication",
        "conversation",
        target.conversationId,
      ])
    : undefined;
  const source = useQuery({
    ...referenceQueries.source(type, sourceId),
    enabled: !target && !!sourceId,
  });
  const record =
    source.isSuccess && source.data.source_id === sourceId && source.data.source_type === type
      ? source.data
      : undefined;
  const destinations = useQuery({
    ...referenceQueries.destinations(type, sourceId),
    enabled: !target && !!record,
  });
  const [chosen, select] = useState("");
  const conversation = target?.conversationId ?? chosen;
  const [mode, setMode] = useState<"share" | "announce">("share");
  const [receipt, setReceipt] = useState<ReferenceReceipt | null>(null);
  const body: ReferencePreviewInput = {
    source_type: type,
    source_id: sourceId,
    conversation_id: conversation,
  };
  const actions = useReferenceActions();
  const canAnnounce =
    type === "school_assignments" &&
    (target ? status : record?.status) === "published" &&
    isOwner === true &&
    can("assignments.write");
  const announce = mode === "announce" && canAnnounce;
  const choices = destinations.isSuccess
    ? destinations.data.map((row) => ({
        sourceId: row.conversation_id,
        title: row.display_title || row.title || t("references.unnamedConversation"),
      }))
    : [];
  const selected = target
    ? !target.pending
    : !!record && choices.some((row) => row.sourceId === conversation);
  const { preview, approved, revision, reason } = useSharePreview(body, announce, selected);
  const destination = current && conversationTitle(current, user?.id);
  const unavailable =
    (source.error as ApiError | null)?.status === 404 || reason === "reference_source_unavailable";
  if (receipt)
    return (
      <Dialog open title={t("references.shared")} onClose={onClose} showCancel>
        <div className="ui-stack">
          {(record || target) && <p>{record?.display_title ?? title}</p>}
          <div className="page-actions">
            <ButtonLink
              variant="secondary"
              href={`/app/communication?conversation=${encodeURIComponent(receipt.conversation_id)}&message=${encodeURIComponent(receipt.message_id)}`}
            >
              {t("references.openMessage")}
            </ButtonLink>
          </div>
        </div>
      </Dialog>
    );
  return (
    <CommandForm
      recoverable
      presentation="dialog"
      title={target ? target.label : t("references.share")}
      values={null}
      onClose={onClose}
      submitLabel={t(announce ? "references.announce" : "references.send")}
      disabled={
        !approved || unavailable || (!target && (source.isFetching || destinations.isFetching))
      }
      onSubmit={async () => {
        if (!announce) return actions.share(body);
        if (!revision) throw Object.assign(new Error(t("references.denied")), { status: 409 });
        try {
          return await actions.announce({
            conversation_id: conversation,
            assignment_id: sourceId,
            expected_revision: revision,
          });
        } catch (error) {
          if ((error as ApiError)?.reason !== "stale_system_post_preview") throw error;
          await preview.refetch();
          throw Object.assign(new Error(t("references.changed")), { status: 409 });
        }
      }}
      onSaved={(receipt) => {
        if (target) {
          toast.success(t("references.shared"));
          onClose();
        } else setReceipt(receipt as ReferenceReceipt);
      }}
    >
      {target ? (
        <div className="communication-share-target">
          <MessagesSquare size={18} aria-hidden="true" />
          <strong>{destination || t("conversation")}</strong>
        </div>
      ) : unavailable ? (
        <EmptyState title={t("references.unavailable")} />
      ) : source.isError ? (
        <ErrorState error={source.error} onRetry={() => source.refetch()} />
      ) : !record ? (
        <LoadingState layout="inline" />
      ) : (
        <>
          <div className="communication-share-target">
            <MessagesSquare size={18} aria-hidden="true" />
            <span className="communication-record-copy">
              <strong>{record.display_title}</strong>
              <SourceDetails title={record.display_title} context={record.context} />
            </span>
          </div>
          {destinations.isPending ? (
            <LoadingState layout="inline" />
          ) : destinations.isError ? (
            <ErrorState error={destinations.error} onRetry={() => destinations.refetch()} />
          ) : !choices.length ? (
            <EmptyState title={t("references.noDestinations")} />
          ) : (
            <RecordSourceSelect
              label={t("references.conversation")}
              value={conversation}
              sourceIds={choices.map((row) => row.sourceId)}
              options={choices}
              onChange={(option) => select(option?.sourceId ?? "")}
            />
          )}
        </>
      )}
      {children}
      {canAnnounce && !unavailable && (target || choices.length > 0) && (
        <ChoiceGroup
          label={t("references.mode")}
          value={mode}
          onChange={setMode}
          options={[
            { value: "share", label: t("references.reference") },
            { value: "announce", label: t("references.announcement") },
          ]}
        />
      )}
      {announce && !unavailable && <p>{t("references.announcementHint")}</p>}
      {selected &&
        (target || !unavailable) &&
        conversation &&
        sourceId &&
        (preview.error ? (
          <ErrorState error={preview.error} onRetry={() => preview.refetch()} />
        ) : (
          <div className="communication-share-access" role="status">
            {preview.isPending || preview.isFetching ? (
              t("references.checking")
            ) : approved ? (
              <>
                <ShieldCheck size={18} aria-hidden="true" />
                {t("references.allowed")}
              </>
            ) : (
              <>
                <ShieldX size={18} aria-hidden="true" />
                {t(denialLabel(reason))}
              </>
            )}
          </div>
        ))}
    </CommandForm>
  );
}
