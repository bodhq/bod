import type { FormField } from "@bod/api-client";

import { useTranslation } from "@bod/core";
import {
  AlignLeft,
  CalendarDays,
  CircleDot,
  Hash,
  ListChecks,
  Paperclip,
  Star,
  TextCursorInput,
  ToggleRight,
} from "lucide-react";

import { defaultRequired } from "../../library/field-contract";

export const fieldIcons = {
  text: AlignLeft,
  short_text: TextCursorInput,
  long_text: AlignLeft,
  date: CalendarDays,
  file: Paperclip,
  number: Hash,
  rating: Star,
  choice: CircleDot,
  multiple_choice: ListChecks,
  boolean: ToggleRight,
};

// pro popis pole formulare, odpoved zobraz pres AnswerValue.
export function FieldSummary({ field, compact = false }: { field: FormField; compact?: boolean }) {
  const { t } = useTranslation("forms");
  const Icon = fieldIcons[field.type];
  const options =
    field.type === "boolean"
      ? [t("yes"), t("no")]
      : field.type === "rating"
        ? field.rating_labels
        : field.options;
  return (
    <span className="form-field-copy">
      <Icon size={17} aria-hidden="true" />
      <span>
        <span className="sr-only">{t(field.type)} </span>
        <span className={compact ? "form-field-label ui-excerpt" : "form-field-label"}>
          {field.label || t("library.blank")}
        </span>
        {!compact && (
          <span className="form-field-description">
            {options?.length ? options.join(", ") : t(field.type)}
          </span>
        )}
      </span>
    </span>
  );
}

// pro nahled otazky, pro vyplneni pouzij AnswerInput.
export function QuestionPreview({ fields }: { fields: FormField[] }) {
  const { t } = useTranslation("forms");
  return (
    <ol className="form-question-preview">
      {fields.map((field) => (
        <li key={field.id}>
          <FieldSummary field={field} />
          <span className="form-field-description">
            {t((field.required ?? defaultRequired) ? "library.required" : "library.optional")}
          </span>
          {!!field.visible_when?.length && (
            <span className="form-field-description">{t("field.conditional")}</span>
          )}
        </li>
      ))}
    </ol>
  );
}
