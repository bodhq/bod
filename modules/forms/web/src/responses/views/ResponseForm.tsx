import type { FormVersionRead, ResponseDraftRead, ResponseRead } from "@bod/api-client";

import {
  Button,
  CommandForm,
  DateText,
  ErrorState,
  LoadingState,
  ProgressMeter,
  RecordAttachments,
  toast,
  useAuthStore,
  useDraftSave,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { type Ref, useState } from "react";

import { formApi, useFormActions } from "../../library/api";
import { rejectedField } from "../../library/field-contract";
import { AnswerFields } from "../components/AnswerFields";
import { useAnswerSheet } from "../hooks/useAnswerSheet";

type Props = {
  form: FormVersionRead;
  onClose: () => void;
  response?: ResponseRead;
  closeRef?: Ref<() => void>;
};

export function ResponseForm(props: Props) {
  const session = useAuthStore((state) => state.sessionVersion);
  const draft = useQuery({
    queryKey: ["forms", "response-draft", props.form.id, session],
    queryFn: ({ signal }) => formApi.draft(props.form.id, signal),
    enabled: !props.response,
    gcTime: 0,
  });
  if (!props.response && draft.isPending) return <LoadingState layout="detail" />;
  if (!props.response && draft.isError && draft.data === undefined)
    return <ErrorState error={draft.error} onRetry={draft.refetch} />;
  return (
    <AnswersForm
      {...props}
      key={`${session}:${props.response?.id ?? props.form.id}`}
      reload={async () => (await draft.refetch({ throwOnError: true })).data ?? null}
      draft={props.response ? null : (draft.data ?? null)}
    />
  );
}

function AnswersForm({
  form,
  response,
  draft,
  reload,
  closeRef,
  onClose,
}: Props & { draft: ResponseDraftRead | null; reload: () => Promise<ResponseDraftRead | null> }) {
  const { t } = useTranslation("forms");
  const { t: coreT } = useTranslation();
  const can = usePermissions();
  const actions = useFormActions();
  const draftActions = useFormActions();
  const sheet = useAnswerSheet(form.fields, response?.answers ?? draft?.answers);
  const [draftRevision, setDraftRevision] = useState(draft?.revision ?? null);
  const valid = sheet.rules.isSuccess && !sheet.errors.size && !sheet.missing.length;
  const [serverField, setServerField] = useState<string>();
  const failed = (error: unknown) => {
    const id = rejectedField(error);
    if (typeof id !== "string" || !sheet.visible.some((field) => field.id === id)) return;
    setServerField(id);
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`[data-question="${CSS.escape(id)}"]`);
      row
        ?.querySelector<HTMLElement>("input:not([type=hidden]), textarea, button")
        ?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center" });
    });
  };
  const draftSave = useDraftSave({
    prepare: async () => {
      setServerField(undefined);
      return { answers: await sheet.prepare(), expected_revision: draftRevision };
    },
    write: async (body) =>
      (await draftActions.saveResponseDraft(form.id, body)) as ResponseDraftRead,
    saved: (result, body) => {
      setDraftRevision(result.revision);
      sheet.markSaved(body.answers);
    },
    reload,
    restore: (current) => {
      setDraftRevision(current?.revision ?? null);
      sheet.restore(current?.answers ?? {});
      setServerField(undefined);
    },
    failed,
  });
  const progress = t("library.answeredCount", {
    answered: sheet.count,
    total: sheet.visible.length,
  });
  return (
    <CommandForm
      presentation={closeRef ? "inline" : "dialog"}
      closeRef={closeRef}
      size="wide"
      feedback={false}
      recoverable
      title={form.title}
      values={null}
      hasPendingChanges={sheet.changed}
      busy={draftSave.saving || sheet.uploading}
      onClose={onClose}
      onSaved={() => {
        toast.success(t(response ? "library.responseUpdated" : "responded"));
        onClose();
      }}
      submitLabel={t(response ? "saveResponse" : "respond")}
      disabled={!valid || draftSave.uncertain || draftSave.conflict}
      onSubmit={async () => {
        setServerField(undefined);
        try {
          const answers = await sheet.prepare();
          return await (response?.revision
            ? actions.changeResponse(form.id, response.id, {
                decision: "edit",
                expected_revision: response.revision,
                answers,
              })
            : actions.respond(form.id, { answers }));
        } catch (error) {
          failed(error);
          throw error;
        }
      }}
    >
      <div className="form-response-header">
        <span className="form-field-description">
          {t("due")} <DateText value={form.due_at} includeTime />
        </span>
        {!response && (
          <div className="page-actions">
            {draftRevision && !sheet.changed && (
              <span className="form-field-description" role="status">
                {t("draftSaved")}
              </span>
            )}
            <Button
              variant="secondary"
              disabled={
                !draftSave.conflict &&
                !draftSave.uncertain &&
                (!sheet.rules.isSuccess ||
                  !sheet.changed ||
                  !!sheet.errors.size ||
                  actions.isPending)
              }
              isLoading={draftSave.saving}
              onClick={draftSave.conflict ? draftSave.replace : draftSave.save}
            >
              {draftSave.conflict
                ? coreT("command.reload")
                : draftSave.uncertain
                  ? coreT("command.verify")
                  : t("library.saveProgress")}
            </Button>
          </div>
        )}
      </div>
      {draftSave.uncertain && <p role="alert">{coreT("command.uncertain")}</p>}
      {draftSave.error != null && !sheet.failure && <ErrorState error={draftSave.error} />}
      {can("forms.read") && (
        <RecordAttachments
          sourceType="school_forms"
          sourceId={form.form_id}
          sourceLabel={form.title}
        />
      )}
      <div className="form-collection-summary">
        <strong>{progress}</strong>
        <ProgressMeter value={sheet.count} max={sheet.visible.length} label={progress} />
      </div>
      <fieldset className="ui-stack" disabled={draftSave.uncertain}>
        <AnswerFields
          sheet={sheet}
          serverField={serverField}
          onEdit={(id) => {
            if (id === serverField) {
              setServerField(undefined);
              draftSave.clearError();
            }
          }}
        />
      </fieldset>
    </CommandForm>
  );
}
