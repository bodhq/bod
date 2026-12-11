import type { FormField, FormVersionRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DateTimePicker,
  Input,
  localInstant,
  schoolInstant,
  Textarea,
  useTranslation,
} from "@bod/core";
import { RecipientPicker } from "@bod/school";
import { useState } from "react";

import { useFormActions } from "../api";

function question(): FormField {
  return {
    id: `question_${crypto.randomUUID().replaceAll("-", "")}`,
    label: "",
    type: "text",
    required: true,
    options: [],
  };
}
export function FormBuilder({
  previous,
  editing = false,
  recipients = [],
  onClose,
  onCreated,
}: {
  previous?: FormVersionRead;
  editing?: boolean;
  recipients?: string[];
  onClose: () => void;
  onCreated?: (record: FormVersionRead) => void;
}) {
  const { t } = useTranslation("forms");
  const actions = useFormActions();
  const [v, set] = useState({
    title: previous?.title ?? "",
    allow_response_edit: previous?.allow_response_edit ?? false,
    allow_response_withdrawal: previous?.allow_response_withdrawal ?? false,
    due_at: editing && previous ? localInstant(previous.due_at) : "",
    recipient_ids: recipients,
    fields: previous?.fields ?? [question()],
  });
  const update = (id: string, change: Partial<FormField>) =>
    set({ ...v, fields: v.fields.map((f) => (f.id === id ? { ...f, ...change } : f)) });
  const valid =
    !!v.title.trim() &&
    !!v.due_at &&
    v.recipient_ids.length > 0 &&
    v.fields.length > 0 &&
    v.fields.every(
      (f) =>
        f.label.trim() &&
        ((f.type !== "choice" && f.type !== "multiple_choice") ||
          (!!f.options?.length &&
            f.options.every((option) => option.trim()) &&
            new Set(f.options).size === f.options.length)),
    );
  return (
    <CommandForm
      title={editing ? t("editDraft") : previous ? t("newVersion") : t("newForm")}
      submitLabel={t("saveDraft")}
      values={v}
      onClose={onClose}
      onSaved={onCreated ? (result) => onCreated(result as FormVersionRead) : undefined}
      disabled={!valid}
      onSubmit={() =>
        editing && previous
          ? actions.updateDraft(previous.id, {
              fields: v.fields,
              recipient_ids: v.recipient_ids,
              due_at: schoolInstant(v.due_at),
              allow_response_edit: v.allow_response_edit,
              allow_response_withdrawal: v.allow_response_withdrawal,
              expected_revision: previous.revision,
            })
          : previous
            ? actions.version(previous.form_id, { ...v, due_at: schoolInstant(v.due_at) })
            : actions.create({ ...v, due_at: schoolInstant(v.due_at) })
      }
    >
      <Input
        label={t("name")}
        readOnly={editing}
        value={v.title}
        onChange={(e) => set({ ...v, title: e.target.value })}
        required
        maxLength={200}
      />
      <DateTimePicker
        label={t("due")}
        value={v.due_at}
        onChange={(due_at) => set({ ...v, due_at })}
        required
      />
      <RecipientPicker
        multiple
        label={t("recipient")}
        value={v.recipient_ids}
        onChange={(recipient_ids) => set({ ...v, recipient_ids })}
      />
      <Checkbox
        label={t("allowResponseEdit")}
        checked={v.allow_response_edit}
        onChange={(event) => set({ ...v, allow_response_edit: event.target.checked })}
      />
      <Checkbox
        label={t("allowResponseWithdrawal")}
        checked={v.allow_response_withdrawal}
        onChange={(event) => set({ ...v, allow_response_withdrawal: event.target.checked })}
      />
      <div className="ui-stack">
        {v.fields.map((f) => (
          <fieldset key={f.id} className="ui-detail-section">
            <legend className="sr-only">{t("question")}</legend>
            <Input
              label={t("question")}
              value={f.label}
              onChange={(e) => update(f.id, { label: e.target.value })}
              required
              maxLength={500}
            />
            <ChoiceGroup
              label={t("type")}
              value={f.type}
              onChange={(type) => update(f.id, { type, options: [] })}
              options={[
                { value: "text", label: t("text") },
                { value: "choice", label: t("choice") },
                { value: "multiple_choice", label: t("multiple_choice") },
                { value: "boolean", label: t("boolean") },
              ]}
            />
            {(f.type === "choice" || f.type === "multiple_choice") && (
              <Textarea
                label={t("options")}
                value={f.options?.join("\n") ?? ""}
                onChange={(e) => update(f.id, { options: e.target.value.split("\n") })}
                required
              />
            )}
            <Checkbox
              label={t("required")}
              checked={f.required ?? true}
              onChange={(e) => update(f.id, { required: e.target.checked })}
            />
            {v.fields.length > 1 && (
              <Button
                variant="secondary"
                tone="danger"
                onClick={() => set({ ...v, fields: v.fields.filter((field) => field.id !== f.id) })}
              >
                {t("remove")}
              </Button>
            )}
          </fieldset>
        ))}
      </div>
      <Button
        variant="secondary"
        disabled={v.fields.length >= 100}
        onClick={() => set({ ...v, fields: [...v.fields, question()] })}
      >
        {t("addQuestion")}
      </Button>
    </CommandForm>
  );
}
