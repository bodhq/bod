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
