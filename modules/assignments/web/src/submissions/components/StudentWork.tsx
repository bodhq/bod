import type { AssignmentDraftRead } from "@bod/api-client";

import { zSaveAssignmentDraft, zSubmitAssignment } from "@bod/api-client/zod.gen";
import {
  AttachmentPicker,
  Button,
  CommandForm,
  DateText,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  Stack,
  StoredAttachments,
  Textarea,
  TextContent,
  toast,
  useDraftSave,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useWorkActions, workQuery } from "../work-api";

const fileLimit = zSaveAssignmentDraft.shape.file_ids.unwrap().unwrap().toJSONSchema().maxItems;
const submissionLimit = zSubmitAssignment.shape.file_ids.unwrap().toJSONSchema().maxItems;
const textLimit = zSaveAssignmentDraft.shape.text.unwrap().unwrap().maxLength ?? undefined;
const submitText = zSubmitAssignment.shape.text;

export function ClosedDraft({ assignmentId }: { assignmentId: string }) {
  const { t } = useTranslation("assignments");
  const query = useQuery(workQuery(assignmentId));
  const draft = query.data;
  return (
    <Panel stack>
      <PanelHeader title={t("work.title")} description={t("work.closed")} />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : draft ? (
        <>
          <p>
            {t("work.saved")} <DateText value={draft.updated_at} includeTime />
          </p>
          {draft.text && (
            <div className="assignment-reading">
              <TextContent>{draft.text}</TextContent>
            </div>
          )}
          <StoredAttachments ids={draft.file_ids ?? []} label={t("work.title")} />
        </>
      ) : (
        <p>{t("work.unavailable")}</p>
      )}
    </Panel>
  );
}

export function StudentWork({
  assignmentId,
  previous,
  onClose,
}: {
  assignmentId: string;
  previous?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const query = useQuery(workQuery(assignmentId));
  if (query.isPending) {
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  }
  if (query.error && query.data === undefined) {
    return (
      <Panel>
        <PanelHeader title={t("work.title")} />
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </Panel>
    );
  }
  return (
    <WorkEditor
      key={assignmentId}
      assignmentId={assignmentId}
      draft={query.data ?? null}
      previous={previous}
      onClose={onClose}
      onReload={async () => {
        const result = await query.refetch();
        if (result.error) throw result.error;
        return result.data ?? null;
      }}
    />
  );
}

function WorkEditor({
  assignmentId,
  previous,
  draft,
  onClose,
  onReload,
}: {
  assignmentId: string;
  previous?: string;
  draft: AssignmentDraftRead | null;
  onClose: () => void;
  onReload: () => Promise<AssignmentDraftRead | null>;
}) {
  const { t } = useTranslation("assignments");
  const { t: coreT } = useTranslation();

  const actions = useWorkActions(assignmentId);
  const can = usePermissions();
  const canAttach = can("media.upload") || can("profile.self.update");
  const [ids, setIds] = useState(draft?.file_ids ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [stored, setStored] = useState(draft);
  const [text, setText] = useState(draft?.text ?? previous ?? "");
  const count = ids.length + files.length;
  const removed = ids.length !== (stored?.file_ids?.length ?? 0);
  const modified = removed || files.length > 0 || text !== (stored?.text ?? previous ?? "");
  const restore = (current: AssignmentDraftRead | null) => {
    setStored(current);
    setText(current?.text ?? previous ?? "");
    setIds(current?.file_ids ?? []);
    setFiles([]);
  };
  const { save, saving, conflict, uncertain, error, replace } = useDraftSave({
    prepare: async () => ({
      ...(await actions.prepare(text, ids, files)),
      expected_revision: stored?.revision ?? null,
    }),
    write: actions.save,
    saved: restore,
    restore,
    reload: onReload,
  });
  return (
    <CommandForm
      presentation="inline"
      feedback={false}
      recoverable
      title={t("work.title")}
      values={null}
      hasPendingChanges={modified || uncertain}
      busy={saving}
      onSaved={() => {
        toast.success(t("board.sent"));
        onClose();
      }}
      submitLabel={t("submit")}
      disabled={
        (!text.trim() && !count) ||
        (count > 0 && !canAttach) ||
        (submissionLimit != null && count > submissionLimit) ||
        !submitText.safeParse(text).success ||
        saving ||
        uncertain ||
        conflict
      }
      onClose={onClose}
      onSubmit={() => actions.submit(text, ids, files)}
    >
      {previous !== undefined && !stored && <p>{t("work.resendFiles")}</p>}
      {stored && (
        <p role="status">
          {t("work.saved")} <DateText value={stored.updated_at} includeTime />
        </p>
      )}
      <Textarea
        aria-label={t("text")}
        placeholder={t("text")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        disabled={saving || uncertain}
        required={!count}
        maxLength={textLimit}
        rows={8}
      />
      <StoredAttachments
        ids={ids}
        label={t("work.title")}
        onChange={canAttach && !saving && !uncertain ? setIds : undefined}
      />
      {!canAttach && count > 0 && <p role="alert">{t("work.permission")}</p>}
      {canAttach && (
        <Stack>
          {(fileLimit == null || ids.length < fileLimit) && (
            <AttachmentPicker
              multiple
              files={files}
              onChange={setFiles}
              limit={fileLimit == null ? undefined : fileLimit - ids.length}
              disabled={saving || uncertain}
            />
          )}
          {actions.uploading ? (
            <p role="status">
              {t("work.uploading", { current: actions.uploading, count: files.length })}
            </p>
          ) : (
            !!count && <p>{t("work.hint")}</p>
          )}
        </Stack>
      )}
      <div className="page-actions">
        <Button
          variant="secondary"
          disabled={
            saving ||
            conflict ||
            (!uncertain &&
              (!modified ||
                (!canAttach && (removed || !!files.length)) ||
                (fileLimit != null && count > fileLimit)))
          }
          isLoading={saving}
          onClick={() => void save()}
        >
          {uncertain ? coreT("command.verify") : t("work.save")}
        </Button>
        {conflict && (
          <Button variant="secondary" disabled={saving} onClick={replace}>
            {coreT("command.reload")}
          </Button>
        )}
      </div>
      {uncertain && <p role="alert">{coreT("command.uncertain")}</p>}
      {error != null && <ErrorState error={error} />}
    </CommandForm>
  );
}
