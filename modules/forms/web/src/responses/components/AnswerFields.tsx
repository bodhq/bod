import type { FormField } from "@bod/api-client";
import type { Answer } from "../answers";

import {
  AttachmentPicker,
  Checkbox,
  ChoiceGroup,
  DatePicker,
  dateLabel,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Select,
  StoredAttachments,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useId, useRef } from "react";

import { defaultRequired } from "../../library/field-contract";
import { pendingFiles } from "../answers";
import { useAnswerSheet } from "../hooks/useAnswerSheet";

type Sheet = ReturnType<typeof useAnswerSheet>;

export function FormPreview({ fields }: { fields: FormField[] }) {
  const { t } = useTranslation("forms");
  const sheet = useAnswerSheet(fields);
  return (
    <div className="ui-stack">
      <p className="form-field-description">{t("library.previewHint")}</p>
      <AnswerFields sheet={sheet} />
    </div>
  );
}

// pro skupinu otazek, jednotlivou odpoved obslouzi AnswerInput.
export function AnswerFields({
  sheet,
  serverField,
  onEdit,
}: {
  sheet: Sheet;
  serverField?: string;
  onEdit?: (fieldId: string) => void;
}) {
  const { t } = useTranslation("forms");
  const list = useRef<HTMLDivElement>(null);
  const first =
    sheet.visible.find((f) => sheet.errors.has(f.id)) ??
    sheet.visible.find((f) => sheet.missing.includes(f.id));
  return (
    <div ref={list} className="form-answer-fields">
      {sheet.rules.isPending && <LoadingState layout="inline" />}
      {sheet.rules.isError && (
        <ErrorState error={sheet.rules.error} onRetry={sheet.rules.refetch} />
      )}
      {sheet.hidden && (
        <p role="status" className="form-field-description">
          {t("answer.hidden")}
        </p>
      )}
      {first && (
        <NavigationButton
          size="default"
          onClick={() => {
            const row = list.current?.querySelector<HTMLElement>(
              `[data-question="${CSS.escape(first.id)}"]`,
            );
            const control = row?.querySelector<HTMLElement>(
              "input:not([type=hidden]):not(:disabled), textarea, button:not(:disabled), [role=combobox]",
            );
            control?.focus({ preventScroll: true });
            (control ?? row)?.scrollIntoView({ block: "center" });
          }}
        >
          {t(sheet.errors.has(first.id) ? "answer.correct" : "answer.complete", {
            label: first.label,
          })}
        </NavigationButton>
      )}
      {sheet.visible.map((field) => {
        const problem = sheet.errors.get(field.id);
        return (
          <div key={field.id} className="form-answer-field ui-stack" data-question={field.id}>
            <AnswerInput
              field={field}
              value={Object.hasOwn(sheet.values, field.id) ? sheet.values[field.id] : undefined}
              set={(value) => {
                onEdit?.(field.id);
                sheet.update(field.id, value);
              }}
              files={pendingFiles(sheet.files, field.id)}
              select={(files) => {
                onEdit?.(field.id);
                sheet.select(field.id, files);
              }}
              error={
                problem ? t(problem) : field.id === serverField ? t("answer.server") : undefined
              }
            />
            {sheet.failure?.id === field.id && <ErrorState error={sheet.failure.error} />}
          </div>
        );
      })}
    </div>
  );
}

// pro vyplneni jedne odpovedi podle typu otazky, pro cteni pouzij AnswerValue.
export function AnswerInput({
  field,
  value,
  set,
  files = [],
  select,
  error,
}: {
  field: FormField;
  value?: Answer;
  set: (value: Answer) => void;
  files?: File[];
  select?: (files: File[]) => void;
  error?: string;
}) {
  const { t } = useTranslation("forms");
  const hint = useId();
  const required = field.required ?? defaultRequired;
  const label = required ? field.label : t("library.optionalLabel", { label: field.label });
  const text = String(value ?? "");
  const selected = Array.isArray(value) ? value : [];
  const base = { label, required, error };
  switch (field.type) {
    case "text":
    case "long_text":
    case "short_text": {
      const Control = field.type === "short_text" ? Input : Textarea;
      return (
        <Control
          {...base}
          value={text}
          description={
            field.max_length == null && !field.min_length
              ? undefined
              : t(
                  field.max_length == null
                    ? "answer.charactersMin"
                    : field.min_length
                      ? "answer.characters"
                      : "answer.charactersMax",
                  {
                    count: Array.from(text).length,
                    min: field.min_length ?? 0,
                    max: field.max_length,
                  },
                )
          }
          onChange={(event) => set(event.target.value)}
        />
      );
    }
    case "number": {
      const rules = [
        field.minimum != null ? t("answer.minimum", { value: field.minimum }) : "",
        field.maximum != null ? t("answer.maximum", { value: field.maximum }) : "",
        field.decimal_places != null ? t("answer.decimals", { value: field.decimal_places }) : "",
      ].filter(Boolean);
      return (
        <Input
          {...base}
          inputMode="decimal"
          description={rules.join(" ")}
          value={text}
          onChange={(event) => set(event.target.value)}
        />
      );
    }
    case "date":
      return (
        <DatePicker
          {...base}
          value={text}
          onChange={set}
          min={field.min_date ?? undefined}
          max={field.max_date ?? undefined}
          description={[
            field.min_date ? t("answer.from", { value: dateLabel(field.min_date) }) : "",
            field.max_date ? t("answer.to", { value: dateLabel(field.max_date) }) : "",
          ]
            .filter(Boolean)
            .join(" ")}
        />
      );
    case "file": {
      const max = field.max_files;
      return (
        <fieldset className="ui-field" aria-describedby={hint} aria-invalid={!!error}>
          <legend>{label}</legend>
          <span className="form-field-description" id={hint}>
            {t(max == null ? "answer.fileCount" : "answer.fileLimit", {
              count: selected.length + files.length,
              max,
            })}
          </span>
          <StoredAttachments label={field.label} ids={selected} onChange={set} />
          {select && (max == null ? !selected.length : selected.length < max) && (
            <AttachmentPicker
              files={files}
              onChange={select}
              multiple={max != null && max > 1}
              limit={max == null ? undefined : max - selected.length}
            />
          )}
          {error && (
            <span className="field-error" role="alert">
              {error}
            </span>
          )}
        </fieldset>
      );
    }
    case "multiple_choice": {
      const max = field.max_choices ?? field.options?.length ?? 0;
      return (
        <fieldset className="ui-field" aria-describedby={hint} aria-invalid={!!error}>
          <legend>{label}</legend>
          <span className="form-field-description" id={hint}>
            {t("answer.choiceLimit", {
              count: selected.length,
              min: Math.max(required ? 1 : 0, field.min_choices ?? 0),
              max,
            })}
          </span>
          {field.options?.map((option) => (
            <Checkbox
              key={option}
              label={option}
              checked={selected.includes(option)}
              disabled={selected.length >= max && !selected.includes(option)}
              onChange={(event) =>
                set(
                  event.target.checked
                    ? [...selected, option]
                    : selected.filter((item) => item !== option),
                )
              }
            />
          ))}
          {error && (
            <span className="field-error" role="alert">
              {error}
            </span>
          )}
        </fieldset>
      );
    }
    default: {
      const options =
        field.type === "boolean"
          ? [
              { value: "true", label: t("yes") },
              { value: "false", label: t("no") },
            ]
          : field.type === "rating"
            ? (field.rating_labels ?? []).map((label, index) => ({
                value: String(index + 1),
                label: t("answer.score", { score: index + 1, label }),
              }))
            : (field.options ?? []).map((value) => ({ value, label: value }));
      const choose = (answer: string) =>
        set(
          !answer
            ? ""
            : field.type === "boolean"
              ? answer === "true"
              : field.type === "rating"
                ? Number(answer)
                : answer,
        );
      if (required && options.length <= 5)
        return (
          <>
            <ChoiceGroup
              label={label}
              showLabel
              layout="wrap"
              stretch={false}
              required
              value={text}
              onChange={choose}
              options={options}
            />
            {error && (
              <span className="field-error" role="alert">
                {error}
              </span>
            )}
          </>
        );
      return (
        <Select {...base} value={text} onValueChange={choose}>
          <option value="">{t("value")}</option>
          {options.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
      );
    }
  }
}
