import type { FieldDefinition, ResourceDefinition, Row } from "./types";

import { i18n as moduleI18n } from "../i18n/runtime";
import { field } from "./fields";

interface ObjectSchema {
  shape: Record<string, unknown>;
  parse: (value: unknown) => Row;
}

const metadata = [
  field("id", { namespace: "core", key: "records.metadata.id" }, "uuid", { required: true }),
  field("created_at", { namespace: "core", key: "records.metadata.createdAt" }, "date-time", {
    required: true,
  }),
  field("updated_at", { namespace: "core", key: "records.metadata.updatedAt" }, "date-time", {
    required: true,
  }),
  field("created_by", { namespace: "core", key: "records.metadata.createdBy" }, "uuid", {
    required: true,
  }),
  field("updated_by", { namespace: "core", key: "records.metadata.updatedBy" }, "uuid", {
    required: true,
  }),
];

type Definition = Omit<
  ResourceDefinition,
  "readFields" | "patchFields" | "parseCreate" | "parsePatch"
> & {
  description: string;
  createSchema: ObjectSchema;
  patchSchema?: ObjectSchema;
  readFields: (string | FieldDefinition)[];
};

/** Keep UI metadata once; the generated patch schema owns editable API fields. */
export function defineResource(config: Definition): ResourceDefinition {
  const { createSchema, patchSchema, readFields, ...definition } = config;
  const fields = new Map([...metadata, ...definition.fields].map((item) => [item.name, item]));
  const resolvedReadFields = readFields.map((item) => {
    if (typeof item !== "string") return item;
    const existing = fields.get(item);
    if (!existing)
      throw new Error(
        moduleI18n.t("core:copy.unknownResourceField", { value0: definition.id, value1: item }),
      );
    return existing;
  });
  for (const name of definition.listFields ?? []) {
    if (!resolvedReadFields.some((item) => item.name === name))
      throw new Error(
        moduleI18n.t("core:copy.unknownListField", { value0: definition.id, value1: name }),
      );
  }
  const resource: ResourceDefinition = {
    ...definition,
    readFields: resolvedReadFields,
    patchFields: Object.keys(patchSchema?.shape ?? {}),
    parseCreate: (value) => createSchema.parse(value),
    parsePatch: patchSchema ? (value) => patchSchema.parse(value) : undefined,
  };
  // lokalizovana metadata musi zustat dynamicka i po sestaveni evidence
  for (const key of ["title", "description", "createLabel", "emptyTitle"] as const) {
    const descriptor = Object.getOwnPropertyDescriptor(config, key);
    if (descriptor?.get) Object.defineProperty(resource, key, descriptor);
  }
  return resource;
}
