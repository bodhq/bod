import type { ImportStudentRow } from "@bod/api-client/types.gen";
import type { RecordScope, Row } from "@bod/core";

import { readDelimited } from "@bod/core";

import { type Delimiter, separators } from "./model";

const rowLimit = 2000;

export function resolveClassNames(
  text: string,
  delimiter: Delimiter,
  mapping: Record<string, string>,
  classes: Row[],
  interval: RecordScope["interval"] | undefined,
  registry = false,
  defaultClass = "",
) {
  if (mapping.class_id) return { error: "import.classConflict" } as const;
  if (registry && (!mapping.external_id || !mapping.first_name || !mapping.last_name))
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
  const counts = new Map<string, number>();
  for (const [index, record] of records.entries()) {
    if (record.length !== headers.length)
      return { error: "import.columnCount", row: index + 1 } as const;
    const cell = (field: string) => record[indices.get(mapping[field] ?? "") ?? -1] ?? "";
    const name = cell("class_name").trim();
    const id = mapping.class_name ? byName.get(name) : defaultClass;
    if (mapping.class_name && (!name || !id))
      return { error: "import.unresolvedClass", row: index + 1 } as const;
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    // do nahledu posilame jen vybrane hodnoty, nikdy cele zdrojove radky
    rows.push({
      external_id: cell("external_id"),
      username: cell("username"),
      first_name: cell("first_name") || null,
      last_name: cell("last_name") || null,
      class_id: id || null,
      valid_from: mapping.valid_from ? cell("valid_from") || null : id ? interval?.start : null,
      valid_to: mapping.valid_to ? cell("valid_to") || null : id ? interval?.end : null,
      study_field_id: cell("study_field_id") || null,
      specialization_id: cell("specialization_id") || null,
    });
  }
  const selected = new Set(Object.values(mapping));
  return { rows, counts, ignored: headers.filter((header) => !selected.has(header)) };
}
