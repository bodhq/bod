import type { FormVersionRead } from "@bod/api-client";

import { zCreateForm } from "@bod/api-client/zod.gen";
import {
  CommandForm,
  DateText,
  DateTimePicker,
  DetailList,
  DetailSection,
  ErrorState,
  Input,
  LoadingState,
  localInstant,
  SettingsList,
  SwitchField,
  schoolInstant,
  useTranslation,
} from "@bod/core";
import { RecipientPicker } from "@bod/school";
import { useState } from "react";

import { useFieldRules, useFormActions } from "../../library/api";
import { formLimits, rejectedField } from "../../library/field-contract";
import { QuestionPreview } from "../../results/components/FieldSummary";
import { QuestionEditor, question } from "../components/QuestionEditor";
import { completeQuestion, prepareFields } from "../question-rules";

// pro navrh formulare, odpovedi sbirej v samostatnem pohledu.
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
  const rules = useFieldRules();
  const actions = useFormActions();
  const [v, set] = useState(() => ({
    title: previous?.title ?? "",
    allow_response_edit:
      previous?.allow_response_edit ?? zCreateForm.shape.allow_response_edit.parse(undefined),
    allow_response_withdrawal:
      previous?.allow_response_withdrawal ??
      zCreateForm.shape.allow_response_withdrawal.parse(undefined),
    due_at: editing && previous ? localInstant(previous.due_at) : "",
    recipient_ids: recipients,
    fields: previous?.fields ?? [question()],
  }));
  const rejected = v.fields.find((item) => item.id === rejectedField(actions.error));
  const contentValid =
    rules.isSuccess &&
    !!v.title.trim() &&
    zCreateForm.shape.title.safeParse(v.title).success &&
    zCreateForm.shape.fields.safeParse(v.fields).success &&
    v.fields.every((item) => completeQuestion(item, v.fields, rules.data));
  const deliveryValid =
    !!v.due_at && zCreateForm.shape.recipient_ids.safeParse(v.recipient_ids).success;
  const valid = contentValid && deliveryValid;
  return (
    <CommandForm
      size="wide"
      feedback="draft"
      title={editing ? t("editDraft") : previous ? t("newVersion") : t("newForm")}
      submitLabel={t("saveDraft")}
      values={v}
      onClose={onClose}
      onSaved={onCreated ? (result) => onCreated(result as FormVersionRead) : undefined}
      disabled={!valid}
      onSubmit={() =>
        editing && previous
          ? actions.updateDraft(previous.id, {
              fields: prepareFields(v.fields),
              recipient_ids: v.recipient_ids,
              due_at: schoolInstant(v.due_at),
              allow_response_edit: v.allow_response_edit,
              allow_response_withdrawal: v.allow_response_withdrawal,
              expected_revision: previous.revision,
            })
          : previous
            ? actions.version(previous.form_id, {
                ...v,
                fields: prepareFields(v.fields),
                due_at: schoolInstant(v.due_at),
              })
            : actions.create({
                ...v,
                fields: prepareFields(v.fields),
                due_at: schoolInstant(v.due_at),
              })
      }
      recoverable
      steps={[
        {
          title: t("library.contentStep"),
          complete: contentValid,
          content: (
            <>
              <Input
                label={t("name")}
                readOnly={editing}
                value={v.title}
                onChange={(e) => set({ ...v, title: e.target.value })}
                required
                maxLength={formLimits.title}
              />
              {rules.isPending && <LoadingState layout="inline" />}
              {rules.isError && <ErrorState error={rules.error} onRetry={rules.refetch} />}
              <QuestionEditor
                rules={rules.data}
                fields={v.fields}
                onChange={(fields) => {
                  if (actions.error) actions.reset();
                  set({ ...v, fields });
                }}
              />
            </>
          ),
        },
        {
          title: t("library.deliveryStep"),
          complete: deliveryValid,
          content: (
            <>
              <RecipientPicker
                purpose="forms"
                multiple
                limit={formLimits.recipients}
                label={t("recipient")}
                value={v.recipient_ids}
                onChange={(recipient_ids) => set({ ...v, recipient_ids })}
              />
              <DateTimePicker
                label={t("due")}
                value={v.due_at}
                onChange={(due_at) => set({ ...v, due_at })}
                required
              />
              <SettingsList>
                <SwitchField
                  label={t("allowResponseEdit")}
                  checked={v.allow_response_edit}
                  onChange={(allow_response_edit) => set({ ...v, allow_response_edit })}
                />
                <SwitchField
                  label={t("allowResponseWithdrawal")}
                  checked={v.allow_response_withdrawal}
                  onChange={(allow_response_withdrawal) => set({ ...v, allow_response_withdrawal })}
                />
              </SettingsList>
            </>
          ),
        },
        {
          title: t("library.reviewStep"),
          complete: valid,
          content: (
            <>
              <p>{t("library.draftHint")}</p>
              <DetailList
                items={[
                  { key: "title", label: t("name"), value: v.title || t("notAnswered") },
                  { key: "recipients", label: t("recipient"), value: v.recipient_ids.length },
                  {
                    key: "due",
                    label: t("due"),
                    value: v.due_at ? (
                      <>
                        <DateText value={v.due_at.slice(0, 10)} /> {v.due_at.slice(11)}
                      </>
                    ) : (
                      t("notAnswered")
                    ),
                  },
                  {
                    key: "edit",
                    label: t("allowResponseEdit"),
                    value: t(v.allow_response_edit ? "yes" : "no"),
                  },
                  {
                    key: "withdraw",
                    label: t("allowResponseWithdrawal"),
                    value: t(v.allow_response_withdrawal ? "yes" : "no"),
                  },
                ]}
              />
              <DetailSection title={t("questions")}>
                <QuestionPreview fields={v.fields} />
              </DetailSection>
            </>
          ),
        },
      ]}
    >
      {rejected && (
        <p role="alert" className="field-error">
          {t("field.rejected", { label: rejected.label })}
        </p>
      )}
    </CommandForm>
  );
}
