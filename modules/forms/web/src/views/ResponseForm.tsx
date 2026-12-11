import type { FormVersionRead, ResponseDraftRead, ResponseRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  ErrorState,
  LoadingState,
  Select,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { formApi, useFormActions } from "../api";

type Props = { form: FormVersionRead; onClose: () => void; response?: ResponseRead };
type Answers = Record<string, string | boolean | string[]>;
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
  const [saved, setSaved] = useState("");
  const valid = form.fields.every(
    (f) =>
      !f.required ||
      (answers[f.id] !== undefined &&
        answers[f.id] !== "" &&
        (!Array.isArray(answers[f.id]) || (answers[f.id] as string[]).length > 0)),
  );
  return (
    <CommandForm
      title={t("questions")}
      values={answers}
      onClose={onClose}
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
      {!response && (
        <div className="ui-stack">
          <div className="page-actions">
            <Button
              variant="secondary"
              disabled={actions.isPending}
              isLoading={draftActions.isPending}
              onClick={async () => {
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
              }}
            >
              {t("saveResponseDraft")}
            </Button>
          </div>
          {saved === JSON.stringify(answers) && <p role="status">{t("draftSaved")}</p>}
          {draftActions.isError && <ErrorState error={draftActions.error} />}
        </div>
      )}
      {form.fields.map((field) =>
        field.type === "text" ? (
          <Textarea
            key={field.id}
            label={field.label}
            required={field.required}
            maxLength={10000}
            value={String(answers[field.id] ?? "")}
            onChange={(e) => set({ ...answers, [field.id]: e.target.value })}
          />
        ) : field.type === "multiple_choice" ? (
          <fieldset key={field.id} className="ui-field">
            <legend>{field.label}</legend>
            {(field.options ?? []).map((option) => (
              <Checkbox
                key={option}
                label={option}
                checked={
                  Array.isArray(answers[field.id]) &&
                  (answers[field.id] as string[]).includes(option)
                }
                onChange={(event) => {
                  const selected = Array.isArray(answers[field.id])
                    ? (answers[field.id] as string[])
                    : [];
                  set({
                    ...answers,
                    [field.id]: event.target.checked
                      ? [...selected, option]
                      : selected.filter((value) => value !== option),
                  });
                }}
              />
            ))}
          </fieldset>
        ) : field.required && (field.type === "boolean" || (field.options?.length ?? 0) <= 4) ? (
          <ChoiceGroup
            key={field.id}
            label={field.label}
            required
            value={String(answers[field.id] ?? "")}
            onChange={(value) =>
              set({ ...answers, [field.id]: field.type === "boolean" ? value === "true" : value })
            }
            options={
              field.type === "boolean"
                ? [
                    { value: "true", label: t("yes") },
                    { value: "false", label: t("no") },
                  ]
                : (field.options ?? []).map((value) => ({ value, label: value }))
            }
          />
        ) : (
          <Select
            key={field.id}
            label={field.label}
            required={field.required}
            value={String(answers[field.id] ?? "")}
            onValueChange={(value) => {
              if (value === "") {
                const next = { ...answers };
                delete next[field.id];
                set(next);
              } else
                set({
                  ...answers,
                  [field.id]: field.type === "boolean" ? value === "true" : value,
                });
            }}
          >
            <option value="">{t("value")}</option>
            {field.type === "boolean" ? (
              <>
                <option value="true">{t("yes")}</option>
                <option value="false">{t("no")}</option>
              </>
            ) : (
              field.options?.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))
            )}
          </Select>
        ),
      )}
    </CommandForm>
  );
}
