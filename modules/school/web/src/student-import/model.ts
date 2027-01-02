import type { CsvImportPreview } from "@bod/api-client/types.gen";

import { readDelimited } from "@bod/core";

export type ImportKind = NonNullable<CsvImportPreview["record_type"]>;
export type Delimiter = NonNullable<CsvImportPreview["delimiter"]>;
export const importKinds = ["student", "parent", "parent_link"] as const;
const identityFields = ["external_id", "username", "first_name", "last_name"] as const;
export const recordKinds = ["person", "parent", "parent_link"] as const;
export type RecordKind = (typeof recordKinds)[number];
const studentFields = ["external_id", "first_name", "last_name"] as const;
const personFields = [...studentFields, "record_code", "email", "phone", "gender"] as const;
export const importFields = {
  person: [
    ...personFields,
    "class_name",
    "valid_from",
    "valid_to",
    "study_field_id",
    "specialization_id",
  ],
  student: [
    ...identityFields,
    "class_name",
    "class_id",
    "valid_from",
    "valid_to",
    "study_field_id",
    "specialization_id",
  ],
  parent: identityFields,
  parent_link: [
    "parent_external_id",
    "student_external_id",
    "relationship",
    "access_from",
    "access_until",
    "record_from",
    "record_to",
    "can_read",
    "can_request_excuse",
    "adult_consent",
    "grant_source",
    "school_year_id",
    "replace_grant_id",
    "replacement_reason",
  ],
} as const;
export type ImportField = (typeof importFields)[ImportKind][number];
export const separators = { comma: ",", semicolon: ";", tab: "\t" } as const;

// pro vyber sloupcu staci hlavicka
export function csvHeaders(content: string, delimiter: Delimiter): string[] {
  const headers = readDelimited(content, separators[delimiter], 1)[0] ?? [];
  return headers.every((header) => header.trim()) && new Set(headers).size === headers.length
    ? headers
    : [];
}

export function mappedFields(kind: ImportKind, registry: boolean): readonly ImportField[] {
  return registry && kind === "parent" ? personFields : importFields[kind];
}

export function templateFields(kind: ImportKind, registry = false): readonly ImportField[] {
  if (kind === "person" || (registry && kind === "parent")) return studentFields;
  if (kind !== "parent_link") return identityFields;
  return [
    "parent_external_id",
    "student_external_id",
    "relationship",
    "access_from",
    "access_until",
    "can_read",
    "can_request_excuse",
    "adult_consent",
    "grant_source",
  ];
}

export function isImportField(field: string): field is ImportField {
  return Object.values(importFields).some((fields) =>
    (fields as readonly string[]).includes(field),
  );
}
