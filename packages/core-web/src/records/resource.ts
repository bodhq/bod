import type { FieldDefinition, ResourceDefinition, Row } from "./types";

import { field } from "./fields";

interface ObjectSchema {
  shape: Record<string, unknown>;
  parse: (value: unknown) => Row;
}

const metadata = [
  field("id", "Identifikátor", "uuid", { required: true }),
  field("created_at", "Vytvořeno", "date-time", { required: true }),
  field("updated_at", "Upraveno", "date-time", { required: true }),
  field("created_by", "Vytvořil", "uuid", { required: true }),
  field("updated_by", "Upravil", "uuid", { required: true }),
];

type Definition = Omit<
  ResourceDefinition,
  "readFields" | "patchFields" | "parseCreate" | "parsePatch"
> & {
  createSchema: ObjectSchema;
  patchSchema?: ObjectSchema;
  readFields: (string | FieldDefinition)[];
};

/** Keep UI metadata once; the generated patch schema owns editable API fields. */
export function defineResource({
  createSchema,
  patchSchema,
  readFields,
  ...definition
}: Definition): ResourceDefinition {
  const fields = new Map([...metadata, ...definition.fields].map((item) => [item.name, item]));
  const resolvedReadFields = readFields.map((item) => {
    if (typeof item !== "string") return item;
    const existing = fields.get(item);
    if (!existing) throw new Error(`Neznámé pole evidence ${definition.id}: ${item}`);
    return existing;
  });
  for (const name of definition.listFields ?? []) {
    if (!resolvedReadFields.some((item) => item.name === name))
      throw new Error(`Neznámé pole seznamu ${definition.id}: ${name}`);
  }
  return {
    ...definition,
    readFields: resolvedReadFields,
    patchFields: Object.keys(patchSchema?.shape ?? {}),
    parseCreate: (value) => createSchema.parse(value),
    parsePatch: patchSchema ? (value) => patchSchema.parse(value) : undefined,
  };
}
