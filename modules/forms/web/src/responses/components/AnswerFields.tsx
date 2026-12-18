import type { FormField } from "@bod/api-client";

import { Checkbox, ChoiceGroup, Select, Textarea, useTranslation } from "@bod/core";
import { useState } from "react";
export type Answers = Record<string, string | boolean | string[]>;
export function FormPreview({ fields }: { fields: FormField[] }) {
  const { t } = useTranslation("forms");
  const [answers, set] = useState<Answers>({});
  return (
    <div className="ui-stack">
      <p className="form-field-description">{t("library.previewHint")}</p>
      <AnswerFields fields={fields} answers={answers} set={set} />
    </div>
  );
}
export function AnswerFields({
  fields,
  answers,
  set,
}: {
  fields: FormField[];
  answers: Answers;
  set: (value: Answers) => void;
}) {
  const { t } = useTranslation("forms");
  return (
    <div className="form-answer-fields">
      {fields.map((field) => {
        const label =
          field.required === false
            ? t("library.optionalLabel", { label: field.label })
            : field.label;
        return (
          <div key={field.id} className="form-answer-field">
            {field.type === "text" ? (
              <Textarea
                label={label}
                required={field.required}
                maxLength={10000}
                value={String(answers[field.id] ?? "")}
                onChange={(e) => set({ ...answers, [field.id]: e.target.value })}
              />
            ) : field.type === "multiple_choice" ? (
              <fieldset className="ui-field">
                <legend>{label}</legend>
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
            ) : field.required !== false &&
              (field.type === "boolean" || (field.options?.length ?? 0) <= 4) ? (
              <ChoiceGroup
                label={label}
                showLabel
                layout="wrap"
                stretch={false}
                required
                value={String(answers[field.id] ?? "")}
                onChange={(value) =>
                  set({
                    ...answers,
                    [field.id]: field.type === "boolean" ? value === "true" : value,
                  })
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
                label={label}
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
            )}
          </div>
        );
      })}
    </div>
  );
}
