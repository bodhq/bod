import type { FieldCondition, FormField } from "@bod/api-client";

import { zFormField } from "@bod/api-client/zod.gen";

import { conditionOperators, defaultOperator } from "../library/field-contract";
import { blank, fieldProblem, numeric } from "../responses/answers";

export type UpdateField = (patch: Partial<FormField>) => void;

export function hasOptions(type: FormField["type"]) {
  return type === "choice" || type === "multiple_choice";
}

export function changeType(
  type: FormField["type"],
  options?: string[],
  labels?: string[],
): Partial<FormField> {
  return {
    type,
    options: hasOptions(type) ? (options ?? ["", ""]) : [],
    rating_labels: type === "rating" ? (labels ?? ["", ""]) : undefined,
    min_length: undefined,
    max_length: undefined,
    minimum: undefined,
    maximum: undefined,
    decimal_places: undefined,
    min_date: undefined,
    max_date: undefined,
    min_choices: undefined,
    max_choices: undefined,
    max_files: undefined,
  };
}

export function operators(source: FormField): NonNullable<FieldCondition["operator"]>[] {
  return conditionOperators.filter((operator) => {
    if (operator === "answered") return true;
    if (operator === "contains")
      return source.type === "multiple_choice" && (source.min_choices ?? 0) <= 1;
    return source.type !== "file" && source.type !== "multiple_choice";
  });
}

export function questionSources(fields: FormField[], field: FormField) {
  const excluded = new Set([field.id]);
  // nabidka vynecha zavisle otazky i pri zmene poradi v editoru
  let before = 0;
  while (before !== excluded.size) {
    before = excluded.size;
    for (const other of fields)
      if (other.visible_when?.some((c) => excluded.has(c.field_id))) excluded.add(other.id);
  }
  return fields.filter((source) => !excluded.has(source.id));
}

function expected(source: FormField | undefined, value: FieldCondition["value"]) {
  return source?.type === "number" && typeof value === "string" && !blank(value)
    ? numeric(value)
    : value;
}

export function prepareFields(fields: FormField[]) {
  const sources = new Map(fields.map((field) => [field.id, field]));
  return fields.map((field) => ({
    ...field,
    visible_when: field.visible_when?.map((condition) => ({
      ...condition,
      value:
        condition.operator === "answered"
          ? undefined
          : expected(sources.get(condition.field_id), condition.value),
    })),
  }));
}

export function validConditions(field: FormField, fields: FormField[]) {
  if (!field.visible_when?.length) return true;
  const sources = questionSources(fields, field);
  return field.visible_when.every((condition) => {
    const source = sources.find((item) => item.id === condition.field_id);
    const op = condition.operator ?? defaultOperator;
    if (!source || !operators(source).includes(op)) return false;
    if (op === "answered") return true;
    const value = expected(source, condition.value);
    return !blank(value) && !fieldProblem(source, op === "contains" ? [value] : value);
  });
}

export function validLimits(field: FormField) {
  switch (field.type) {
    case "date":
      return !field.min_date || !field.max_date || field.min_date <= field.max_date;
    case "number":
      return field.minimum == null || field.maximum == null || field.minimum <= field.maximum;
    case "multiple_choice": {
      const length = field.options?.length ?? 0;
      return (
        (field.max_choices ?? length) <= length &&
        (field.min_choices ?? 0) <= (field.max_choices ?? length)
      );
    }
    case "text":
    case "short_text":
    case "long_text":
      return (
        field.min_length == null || field.max_length == null || field.min_length <= field.max_length
      );
    default:
      return true;
  }
}

export function validRatingLabel(label: string) {
  return zFormField.shape.rating_labels.unwrap().element.safeParse(label).success;
}

export function completeQuestion(field: FormField, fields: FormField[]) {
  if (
    !zFormField.safeParse(field).success ||
    !field.label.trim() ||
    !validLimits(field) ||
    !validConditions(field, fields)
  )
    return false;
  if (field.type === "rating") {
    const labels = field.rating_labels ?? [];
    return labels.length > 0 && labels.every((label) => !!label.trim() && validRatingLabel(label));
  }
  if (!hasOptions(field.type)) return true;
  const values = (field.options ?? []).map((option) => option.trim());
  return (
    values.length > 0 &&
    values.every(
      (value) =>
        value.length > 0 && zFormField.shape.options.unwrap().element.safeParse(value).success,
    ) &&
    new Set(values).size === values.length
  );
}
