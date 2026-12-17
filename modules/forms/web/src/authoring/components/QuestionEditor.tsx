import type { FormField } from "@bod/api-client";

import {
  AnswerOptions,
  Checkbox,
  ChoiceGroup,
  Input,
  QuestionWorkspace,
  useTranslation,
} from "@bod/core";
import { useRef } from "react";

import { FieldSummary, fieldIcons } from "../../results/components/FieldSummary";

export function question(source?: FormField): FormField {
  return {
    label: "",
    type: "text",
    required: true,
    options: [],
    ...source,
    id: `question_${crypto.randomUUID().replaceAll("-", "")}`,
  };
}

function hasOptions(type: FormField["type"]) {
  return type === "choice" || type === "multiple_choice";
}

export function completeQuestion(field: FormField) {
  const values = (field.options ?? []).map((option) => option.trim());
  return (
    !!field.label.trim() &&
    (!hasOptions(field.type) ||
      (values.length > 0 &&
        values.length <= 100 &&
        values.every((value) => value.length > 0 && value.length <= 1000) &&
        new Set(values).size === values.length))
  );
}

export function QuestionEditor({
  fields,
  onChange,
}: {
  fields: FormField[];
  onChange: (fields: FormField[]) => void;
}) {
  const { t } = useTranslation("forms");

  const previousOptions = useRef(new Map<string, string[]>());
  return (
    <QuestionWorkspace
      fields={fields}
      onChange={onChange}
      create={question}
      complete={completeQuestion}
      summary={(item) => <FieldSummary field={item} compact />}
    >
      {(field, update) => (
        <>
          <Input
            aria-label={t("question")}
            placeholder={t("library.blank")}
            required
            maxLength={500}
            value={field.label}
            onChange={(event) => update({ label: event.target.value })}
          />
          <ChoiceGroup
            label={t("type")}
            showLabel
            layout="wrap"
            stretch={false}
            value={field.type}
            onChange={(type) => {
              if (field.options?.length) previousOptions.current.set(field.id, field.options);
              update({
                type,
                options: hasOptions(type)
                  ? (previousOptions.current.get(field.id) ?? ["", ""])
                  : [],
              });
            }}
            options={(
              [
                ["text", "text"],
                ["choice", "library.single"],
                ["multiple_choice", "library.multiple"],
                ["boolean", "boolean"],
              ] as const
            ).map(([value, label]) => {
              const Icon = fieldIcons[value];
              return { value, label: t(label), icon: <Icon aria-hidden="true" /> };
            })}
          />
          {hasOptions(field.type) && (
            <AnswerOptions
              key={field.id}
              values={field.options ?? []}
              multiple={field.type === "multiple_choice"}
              onChange={(options) => update({ options })}
            />
          )}
          <Checkbox
            label={t("required")}
            checked={field.required !== false}
            onChange={(e) => update({ required: e.target.checked })}
          />
        </>
      )}
    </QuestionWorkspace>
  );
}
