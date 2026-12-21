import type { FormField } from "@bod/api-client";
import type { FieldRules } from "../../library/field-contract";

import {
  AnswerOptions,
  Checkbox,
  Input,
  QuestionWorkspace,
  Select,
  useTranslation,
} from "@bod/core";
import { useRef } from "react";

import { defaultRequired, fieldTypes, formLimits } from "../../library/field-contract";
import { FieldSummary } from "../../results/components/FieldSummary";
import { changeType, completeQuestion, hasOptions, validRatingLabel } from "../question-rules";
import { QuestionConditions, QuestionLimits } from "./QuestionRules";

export function question(source?: FormField): FormField {
  return {
    label: "",
    type: "text",
    required: defaultRequired,
    options: [],
    ...source,
    id: `question_${crypto.randomUUID().replaceAll("-", "")}`,
  };
}

export function QuestionEditor({
  fields,
  rules,
  onChange,
}: {
  fields: FormField[];
  rules?: FieldRules | null;
  onChange: (fields: FormField[]) => void;
}) {
  const { t } = useTranslation("forms");

  const minimumRatings = rules?.min_rating_labels ?? formLimits.minimumRatings;
  const ratingLength = rules?.max_rating_label_length ?? formLimits.ratingLabelLength;
  const previousOptions = useRef(new Map<string, string[]>());
  const previousLabels = useRef(new Map<string, string[]>());
  return (
    <QuestionWorkspace
      fields={fields}
      maximum={formLimits.questions}
      onChange={onChange}
      create={question}
      complete={(item) => completeQuestion(item, fields, rules)}
      summary={(item) => <FieldSummary field={item} compact />}
    >
      {(field, update) => (
        <>
          <Input
            aria-label={t("question")}
            placeholder={t("library.blank")}
            required
            maxLength={formLimits.label}
            value={field.label}
            onChange={(event) => update({ label: event.target.value })}
          />
          <Select
            label={t("type")}
            value={field.type}
            onValueChange={(value) => {
              const type = fieldTypes.find((type) => type === value);
              if (!type || type === field.type) return;
              if (field.options?.length) previousOptions.current.set(field.id, field.options);
              if (field.rating_labels?.length)
                previousLabels.current.set(field.id, field.rating_labels);
              update(
                changeType(
                  type,
                  previousOptions.current.get(field.id),
                  previousLabels.current.get(field.id),
                  minimumRatings,
                ),
              );
            }}
          >
            {fieldTypes.map((type) => (
              <option key={type} value={type}>
                {t(type)}
              </option>
            ))}
          </Select>
          {field.type === "rating" && (
            <fieldset className="ui-field">
              <legend>{t("field.labels")}</legend>
              <AnswerOptions
                key={field.id}
                values={field.rating_labels ?? []}
                minimum={minimumRatings}
                maximum={formLimits.ratings}
                maxLength={ratingLength}
                unique={false}
                onChange={(rating_labels) => update({ rating_labels })}
              />
              {ratingLength != null &&
                field.rating_labels?.some((label) => !validRatingLabel(label, rules)) && (
                  <p role="alert" className="field-error">
                    {t("field.ratingLimit", { limit: ratingLength })}
                  </p>
                )}
            </fieldset>
          )}
          {hasOptions(field.type) && (
            <AnswerOptions
              key={field.id}
              values={field.options ?? []}
              maximum={formLimits.options}
              maxLength={rules?.max_option_length ?? formLimits.optionLength}
              multiple={field.type === "multiple_choice"}
              onChange={(options) => update({ options })}
            />
          )}
          <QuestionLimits defaults={rules} field={field} update={update} />
          <Checkbox
            label={t("required")}
            checked={field.required ?? defaultRequired}
            onChange={(e) => update({ required: e.target.checked })}
          />
          <QuestionConditions defaults={rules} fields={fields} field={field} update={update} />
          {formLimits.questions != null && fields.length > formLimits.questions && (
            <p role="alert">{t("field.limit", { limit: formLimits.questions })}</p>
          )}
        </>
      )}
    </QuestionWorkspace>
  );
}
