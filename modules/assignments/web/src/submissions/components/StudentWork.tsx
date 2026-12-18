import type { AssignmentDraftRead, SaveAssignmentDraft } from "@bod/api-client";

import {
  AttachmentPicker,
  Button,
  CommandForm,
  DateText,
  ErrorState,
  isUncertainCommandError,
  LoadingState,
  Panel,
  PanelHeader,
  Textarea,
  toast,
  useConfirm,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { useWorkActions, workQuery } from "../work-api";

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
  const confirm = useConfirm();
  const actions = useWorkActions(assignmentId);
  const canAttach = usePermissions()("profile.self.update");
  const [files, setFiles] = useState<File[]>([]);
  const [stored, setStored] = useState(draft);
  const [text, setText] = useState(draft?.text ?? previous ?? "");
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [conflict, setConflict] = useState(false);
  const original = useRef<Omit<SaveAssignmentDraft, "command_id"> | null>(null);
  const modified = files.length > 0 || text !== (stored?.text ?? previous ?? "");
  const close = () => {
    if (saving) return;
    if (!uncertain) return onClose();
    confirm({
      title: coreT("command.closeTitle"),
      description: coreT("command.closeHint"),
      confirmLabel: coreT("common.close"),
      onConfirm: onClose,
    });
  };
  const save = async () => {
    if (saving) return;
    const body = original.current ?? { text, expected_revision: stored?.revision ?? null };
    original.current = body;
    setSaving(true);
    setError(null);
    try {
      const saved = await actions.save(body);
      original.current = null;
      setUncertain(false);
      setConflict(false);
      setStored(saved);
    } catch (reason) {
      const unknown = isUncertainCommandError(reason);
      setUncertain(unknown);
      setConflict((reason as { status?: number } | null)?.status === 409);
      if (!unknown) original.current = null;
      setError(reason);
    } finally {
      setSaving(false);
    }
  };
  const reload = () => {
    confirm({
      title: t("work.reloadTitle"),
      description: t("work.reloadHint"),
      confirmLabel: t("work.reload"),
      destructive: true,
      onConfirm: async () => {
        setSaving(true);
        try {
          const current = await onReload();
          setStored(current);
          setText(current?.text ?? previous ?? "");
          setConflict(false);
          setError(null);
          original.current = null;
        } catch (reason) {
          setError(reason);
        } finally {
          setSaving(false);
        }
      },
    });
  };
  return (
    <CommandForm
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
        (!text.trim() && !files.length) ||
        (files.length > 0 && !canAttach) ||
        saving ||
        uncertain ||
        conflict
      }
      onClose={close}
      onSubmit={() => actions.submit(text, files)}
    >
      {previous !== undefined && <p>{t("work.resendFiles")}</p>}
      {stored && (
        <p>
          {t("work.saved")} <DateText value={stored.updated_at} includeTime />
        </p>
      )}
      <Textarea
        aria-label={t("text")}
        placeholder={t("text")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        disabled={saving || uncertain}
        required={!files.length}
        maxLength={50000}
        rows={8}
      />
      {canAttach && (
        <div className="ui-stack">
          <AttachmentPicker
            multiple
            files={files}
            onChange={setFiles}
            disabled={saving || uncertain}
          />
          {actions.uploading ? (
            <p role="status">
              {t("work.uploading", { current: actions.uploading, count: files.length })}
            </p>
          ) : (
            !!files.length && <p>{t("work.filesHint")}</p>
          )}
        </div>
      )}
      <div className="page-actions">
        <Button
          variant="secondary"
          disabled={saving || conflict || (!uncertain && text === (stored?.text ?? previous ?? ""))}
          isLoading={saving}
          onClick={() => void save()}
        >
          {uncertain ? coreT("command.verify") : t("work.save")}
        </Button>
        {conflict && (
          <Button variant="secondary" disabled={saving} onClick={reload}>
            {t("work.reload")}
          </Button>
        )}
      </div>
      {uncertain && <p role="alert">{t("work.uncertain")}</p>}
      {error != null && <ErrorState error={error} />}
    </CommandForm>
  );
}
