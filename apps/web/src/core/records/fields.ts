import type { FieldDefinition } from "./types";

/** Form and read metadata share explicit defaults; validation remains in the API schemas. */
export function field(
  name: string,
  label: string,
  type: string = "string",
  {
    required = false,
    nullable = false,
    ...options
  }: Partial<Omit<FieldDefinition, "name" | "label" | "type">> = {},
): FieldDefinition {
  return { name, label, type, required, nullable, ...options };
}

export const isTextField = (name: string) =>
  ["description", "note", "topic", "reason", "decision_note"].includes(name);
