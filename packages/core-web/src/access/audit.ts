import type { AuditEventRead } from "@bod/api-client/types.gen";
import type { FieldDefinition } from "../records/types";

export interface AuditChange {
  key: string;
  field?: FieldDefinition;
  before: unknown;
  after: unknown;
}

const sensitiveKey =
  /password|secret|token|cookie|credential|authorization|api[_-]?key|private[_-]?key/i;
const emptyValue = (value: unknown) =>
  value == null || value === "" || (Array.isArray(value) && value.length === 0);
const systemFields = new Set([
  "id",
  "created_at",
  "created_by",
  "updated_at",
  "updated_by",
  "recorded_at",
  "recorded_by",
]);

export function auditChanges(event: AuditEventRead, fields: FieldDefinition[]) {
  const before = event.before_data ?? {};
  const after = event.after_data ?? {};
  const definitions = new Map(fields.map((field) => [field.name, field]));
  const changes = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(
      (key) =>
        !sensitiveKey.test(key) && JSON.stringify(before[key]) !== JSON.stringify(after[key]),
    )
    .map((key) => ({ key, field: definitions.get(key), before: before[key], after: after[key] }));
  const technical = (change: AuditChange) =>
    (emptyValue(change.before) && emptyValue(change.after)) ||
    !change.field ||
    systemFields.has(change.key) ||
    [change.before, change.after].some(
      (value) =>
        value != null &&
        typeof value === "object" &&
        (!Array.isArray(value) || value.some((item) => item != null && typeof item === "object")),
    );
  return {
    visible: changes.filter((change) => !technical(change)),
    technical: changes.filter(technical),
  };
}

export function technicalAuditValue(value: unknown, hidden: string): string {
  if (value == null) return "—";
  if (typeof value !== "object") return String(value);
  return JSON.stringify(value, (key, item) => (sensitiveKey.test(key) ? hidden : item), 2);
}
