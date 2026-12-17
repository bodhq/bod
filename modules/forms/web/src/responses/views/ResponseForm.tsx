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
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { formApi, useFormActions } from "../../library/api";
import { AnswerFields, type Answers } from "../components/AnswerFields";

type Props = { form: FormVersionRead; onClose: () => void; response?: ResponseRead };

export function ResponseForm(props: Props) {
  const draft = useQuery({
    queryKey: ["forms", "response-draft", props.form.id],
    queryFn: ({ signal }) => formApi.draft(props.form.id, signal),
    enabled: !props.response,
  });
  if (!props.response && draft.isPending) return <LoadingState />;
  if (!props.response && draft.isError)
    return <ErrorState error={draft.error} onRetry={draft.refetch} />;
  return <AnswersForm {...props} draft={draft.data ?? null} />;
}
function AnswersForm({
  form,
  response,
  draft,
  onClose,
}: Props & { draft: ResponseDraftRead | null }) {
  const { t } = useTranslation("forms");
  const can = usePermissions();
  const actions = useFormActions();
  const draftActions = useFormActions();
  const [answers, set] = useState<Answers>(() =>
    Object.fromEntries(
      Object.entries(response?.answers ?? draft?.answers ?? {}).filter(
        (entry): entry is [string, Answers[string]] =>
          typeof entry[1] === "string" ||
          typeof entry[1] === "boolean" ||
          (Array.isArray(entry[1]) && entry[1].every((item) => typeof item === "string")),
      ),
    ),
  );
  const [draftRevision, setDraftRevision] = useState(draft?.revision ?? null);
  const [saved, setSaved] = useState(() => JSON.stringify(answers));
  const changed = JSON.stringify(answers) !== saved;
  const answered = (id: string) => {
    const value = answers[id];
    return Array.isArray(value)
      ? value.length > 0
      : typeof value === "string"
        ? !!value.trim()
        : typeof value === "boolean";
  };
  const count = form.fields.filter((field) => answered(field.id)).length;
  const valid = form.fields.every((field) => field.required === false || answered(field.id));
  const saveDraft = async () => {
    const snapshot = JSON.stringify(answers);
    try {
      const result = (await draftActions.saveResponseDraft(form.id, {
        answers,
        expected_revision: draftRevision,
      })) as ResponseDraftRead;
      setDraftRevision(result.revision);
      setSaved(snapshot);
    } catch {
      /* chybu zobrazuje stav prikazu */
    }
  };
  const progress = t("library.answeredCount", { answered: count, total: form.fields.length });
  return (
    <CommandForm
      title={form.title}
      values={null}
      hasPendingChanges={changed}
      onClose={onClose}
      onSaved={() => {
        toast.success(t(response ? "library.responseUpdated" : "responded"));
        onClose();
      }}
      submitLabel={t(response ? "saveResponse" : "respond")}
      disabled={!valid || draftActions.isPending}
      onSubmit={() =>
        response?.revision
          ? actions.changeResponse(form.id, response.id, {
              decision: "edit",
              expected_revision: response.revision,
              answers,
            })
          : actions.respond(form.id, { answers })
      }
    >
      <div className="form-response-header">
        <span className="form-field-description">
          {t("due")} <DateText value={form.due_at} includeTime />
        </span>
        {!response && (
          <div className="page-actions">
            {draftRevision && !changed && (
              <span className="form-field-description" role="status">
                {t("draftSaved")}
              </span>
            )}
            <Button
              variant="secondary"
              disabled={!changed || actions.isPending}
              isLoading={draftActions.isPending}
              onClick={saveDraft}
            >
              {t("library.saveProgress")}
            </Button>
          </div>
        )}
      </div>
      {draftActions.isError && <ErrorState error={draftActions.error} />}
      {can("forms.read") && (
        <RecordAttachments
          sourceType="school_forms"
          sourceId={form.form_id}
          sourceLabel={form.title}
        />
      )}
      <div className="form-collection-summary">
        <strong>{progress}</strong>
        <ProgressMeter value={count} max={form.fields.length} label={progress} />
      </div>
      <AnswerFields fields={form.fields} answers={answers} set={set} />
    </CommandForm>
  );
}
