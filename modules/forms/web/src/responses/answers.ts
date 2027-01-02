import type { FormField } from "@bod/api-client";

import { zFormField, zMediaFileRead } from "@bod/api-client/zod.gen";

import { bounds, defaultOperator, defaultRequired } from "../library/field-contract";
export type Answer = string | number | boolean | string[];
export type Answers = Record<string, Answer>;
export type PendingFiles = Record<string, File[]>;

export function pendingFiles(files: PendingFiles, id: string) {
  return Object.hasOwn(files, id) ? (files[id] ?? []) : [];
}

export function readAnswers(raw: Record<string, unknown>): Answers {
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, Answer] => {
      const value = entry[1];
      return (
        typeof value === "boolean" ||
        typeof value === "number" ||
        typeof value === "string" ||
        (Array.isArray(value) && value.every((item) => typeof item === "string"))
      );
    }),
  );
}

export const blank = (value: unknown) =>
  value == null || value === "" || (Array.isArray(value) && !value.length);

export function numeric(value: string) {
  const clean = value.trim().replace(",", ".");
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(clean) ? Number(clean) : Number.NaN;
}

export function fieldProblem(field: FormField, value: unknown, pending = 0) {
  if (blank(value) && !pending) return undefined;
  switch (field.type) {
    case "number": {
      if (typeof value !== "number" || !bounds.maximum.safeParse(value).success)
        return "answer.number";
      if (
        (field.minimum != null && value < field.minimum) ||
        (field.maximum != null && value > field.maximum)
      )
        return "answer.range";
      const [base, exponent] = String(value).split("e");
      const places = (base?.split(".")[1]?.length ?? 0) - Number(exponent ?? 0);
      if (field.decimal_places != null && places > field.decimal_places) return "answer.precision";
      return;
    }
    case "date":
      if (
        typeof value !== "string" ||
        !zFormField.shape.min_date.safeParse(value).success ||
        value.startsWith("0000") ||
        !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value ||
        (field.min_date && value < field.min_date) ||
        (field.max_date && value > field.max_date)
      )
        return "answer.date";
      return;
    case "boolean":
      return typeof value === "boolean" ? undefined : "answer.invalid";
    case "choice":
      return typeof value === "string" && field.options?.includes(value)
        ? undefined
        : "answer.invalid";
    case "rating":
      return typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= (field.rating_labels?.length ?? 0)
        ? undefined
        : "answer.invalid";
    case "multiple_choice":
      if (
        !Array.isArray(value) ||
        !value.every((item) => field.options?.includes(item)) ||
        new Set(value).size !== value.length
      )
        return "answer.invalid";
      if (
        value.length < (field.min_choices ?? 0) ||
        value.length > (field.max_choices ?? field.options?.length ?? 0)
      )
        return "answer.choices";
      return;
    case "file": {
      const files = value ?? [];
      if (
        !Array.isArray(files) ||
        !files.every((id) => zMediaFileRead.shape.id.safeParse(id).success)
      )
        return "answer.invalid";
      if (
        new Set(files).size !== files.length ||
        (field.max_files != null && files.length + pending > field.max_files)
      )
        return "answer.files";
      return;
    }
    default:
      if (typeof value !== "string") return "answer.invalid";
      if (
        Array.from(value).length < (field.min_length ?? 0) ||
        (field.max_length != null && Array.from(value).length > field.max_length)
      )
        return "answer.length";
  }
}

// podminky mohou odkazovat i na pozdejsi otazku, skryty zdroj nikdy nevyhovuje
export function visibleFields(fields: FormField[], answers: Answers, files: PendingFiles = {}) {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const seen = new Map<string, boolean>();
  function visible(id: string): boolean {
    const source = byId.get(id);
    if (!source) return false;
    if (seen.has(id)) return !!seen.get(id);
    seen.set(id, false);
    const show = (source.visible_when ?? []).every(
      ({ field_id, operator = defaultOperator, value }) => {
        if (!visible(field_id)) return false;
        const actual = Object.hasOwn(answers, field_id) ? answers[field_id] : undefined;
        if (operator === "answered")
          return !blank(actual) || !!pendingFiles(files, field_id).length;
        if (blank(actual)) return false;
        if (operator === "contains")
          return Array.isArray(actual) && typeof value === "string" && actual.includes(value);
        return operator === "not_equals" ? actual !== value : actual === value;
      },
    );
    seen.set(id, show);
    return show;
  }
  return fields.filter((field) => visible(field.id));
}

export function answerSheet(fields: FormField[], raw: Answers, files: PendingFiles) {
  const values: Answers = Object.create(null);
  for (const field of fields) {
    const value = Object.hasOwn(raw, field.id) ? raw[field.id] : undefined;
    if (value == null || blank(value)) continue;
    values[field.id] =
      field.type === "number" && typeof value === "string" ? numeric(value) : value;
  }
  const visible = visibleFields(fields, values, files);
  const answers: Answers = Object.create(null);
  const errors = new Map<string, NonNullable<ReturnType<typeof fieldProblem>>>();
  const missing: string[] = [];
  let count = 0;
  for (const field of visible) {
    const value = values[field.id];
    const queued = pendingFiles(files, field.id).length;
    const error = fieldProblem(field, value, queued);
    if (value !== undefined) answers[field.id] = value;
    if (error) errors.set(field.id, error);
    else if (!blank(value) || queued) count++;
    else if (field.required ?? defaultRequired) missing.push(field.id);
  }
  const hidden = fields.some(
    (field) =>
      !visible.includes(field) &&
      (Object.hasOwn(values, field.id) || !!pendingFiles(files, field.id).length),
  );
  return { visible, answers, errors, count, missing, hidden };
}
