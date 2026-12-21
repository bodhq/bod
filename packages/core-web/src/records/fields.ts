import type { FieldDefinition } from "./types";

import { type MessageReference, messageLabel } from "../i18n/runtime";

// formular a detail sdileji metadata; preklad popisku se vyhodnoti az pri cteni
export function field(
  name: string,
  label: string | MessageReference,
  type: string = "string",
  {
    required = false,
    nullable = false,
    ...options
  }: Partial<Omit<FieldDefinition, "name" | "label" | "type">> = {},
): FieldDefinition {
  return {
    name,
    get label() {
      return typeof label === "string" ? label : messageLabel(label);
    },
    type,
    required,
    nullable,
    ...options,
  };
}

export const isTextField = (name: string) =>
  ["description", "note", "topic", "reason", "excuse_reason", "decision_note"].includes(name);

const rangePairs = [
  ["starts_on", "ends_on", "date"],
  ["valid_from", "valid_to", "date"],
  ["starts_at", "ends_at", "date-time"],
  ["start_time", "end_time", "time"],
] as const;

export function recordRanges(fields: FieldDefinition[]) {
  const ranges = new Map<string, FieldDefinition>();
  for (const [from, to, type] of rangePairs) {
    const start = fields.find((field) => field.name === from && field.type === type);
    const end = fields.find((field) => field.name === to && field.type === type);
    if (
      !start ||
      !end ||
      start.control ||
      end.control ||
      start.options ||
      end.options ||
      start.reference ||
      end.reference
    )
      continue;
    if (type !== "date" && (!start.required || !end.required)) continue;
    ranges.set(from, end);
  }
  return ranges;
}
