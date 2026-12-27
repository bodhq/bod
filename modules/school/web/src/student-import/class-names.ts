import type {
  ImportParentLinkRow,
  ImportStudentRow,
  RecordImportRow,
} from "@bod/api-client/types.gen";
import type { RecordScope, Row } from "@bod/core";

import {
  zImportParentLinkRow,
  zImportPreviewRequest,
  zRecordImportRow,
} from "@bod/api-client/zod.gen";
import { readDelimited } from "@bod/core";

import { type Delimiter, importFields, type RecordKind, separators } from "./model";

const contract = zImportPreviewRequest.shape;
export const genders = zRecordImportRow.shape.gender.unwrap().unwrap().options;

function linkValue(field: (typeof importFields.parent_link)[number], value: string) {
  if (field === "can_read" || field === "can_request_excuse" || field === "adult_consent") {
    if (value === "true") return true;
    if (value === "false") return false;
    return value;
  }
  return value || null;
}

export function resolveClassNames(
  text: string,
  delimiter: Delimiter,
  mapping: Record<string, string>,
  classes: Row[],
  interval: RecordScope["interval"] | undefined,
  registryKind?: RecordKind,
  defaultClass = "",
) {
  const registry = !!registryKind;
  const links = registryKind === "parent_link";
  const schema = links ? contract.parent_links : registry ? contract.records : contract.rows;
  const rowLimit = schema.unwrap().toJSONSchema().maxItems;
  if (!rowLimit) return { error: "import.invalidFileRows" } as const;
  if (mapping.class_id) return { error: "import.classConflict" } as const;
  if (registry && !links && (!mapping.external_id || !mapping.first_name || !mapping.last_name))
    return { error: "import.recordRequired" } as const;
  if (!registry && (!mapping.external_id || !mapping.username))
    return { error: "import.identityRequired" } as const;
  const [headers, ...records] = readDelimited(text, separators[delimiter], rowLimit + 2);
  if (!headers || !records.length || records.length > rowLimit)
    return { error: "import.invalidFileRows" } as const;

  // shoda musi byt jednoznacna v ramci vybraneho skolniho roku
  const byName = new Map<string, string | null>();
  for (const entry of classes) {
    if (typeof entry.name !== "string" || typeof entry.id !== "string") continue;
    const name = entry.name.trim();
    byName.set(name, byName.has(name) ? null : entry.id);
  }
  const indices = new Map(headers.map((header, index) => [header, index]));
  const rows: ImportStudentRow[] = [];
  const people: RecordImportRow[] = [];
  const grants: ImportParentLinkRow[] = [];
  const counts = new Map<string, number>();
  for (const [index, record] of records.entries()) {
    if (record.length !== headers.length)
      return { error: "import.columnCount", row: index + 1 } as const;
    const cell = (field: string) => record[indices.get(mapping[field] ?? "") ?? -1] ?? "";
    if (links) {
      const link = zImportParentLinkRow.safeParse(
        Object.fromEntries(
          importFields.parent_link.map((field) => [field, linkValue(field, cell(field).trim())]),
        ),
      );
      if (!link.success) return { error: "import.invalidLink", row: index + 1 } as const;
      grants.push(link.data);
      continue;
    }
    const name = cell("class_name").trim();
    const id = mapping.class_name ? byName.get(name) : defaultClass;
    if (mapping.class_name && (!name || !id))
      return { error: "import.unresolvedClass", row: index + 1 } as const;
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    // do nahledu posilame jen vybrane hodnoty, nikdy cele zdrojove radky
    const common = {
      external_id: cell("external_id"),
      first_name: cell("first_name"),
      last_name: cell("last_name"),
    };
    const enrollment = {
      class_id: id || null,
      valid_from: mapping.valid_from ? cell("valid_from") || null : id ? interval?.start : null,
      valid_to: mapping.valid_to ? cell("valid_to") || null : id ? interval?.end : null,
      study_field_id: cell("study_field_id") || null,
      specialization_id: cell("specialization_id") || null,
    };
    if (registry) {
      const record = zRecordImportRow.safeParse({
        ...common,
        ...(registryKind === "person" ? enrollment : {}),
        role: registryKind === "person" ? "student" : "parent",
        email: cell("email") || null,
        phone: cell("phone") || null,
        gender: cell("gender") || null,
        record_code: cell("record_code") || null,
      });
      if (!record.success) return { error: "import.invalidRecord", row: index + 1 } as const;
      people.push(record.data);
    } else
      rows.push({
        ...common,
        ...enrollment,
        username: cell("username"),
        first_name: common.first_name || null,
        last_name: common.last_name || null,
      });
  }
  const selected = new Set(Object.values(mapping));
  return {
    rows,
    people,
    grants,
    counts,
    ignored: headers.filter((header) => !selected.has(header)),
  };
}
