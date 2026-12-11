import type { AuditEventRead, PermissionRead } from "@bod/api-client/types.gen";
import type { FieldDefinition, ResourceDefinition, Row } from "../../records/types";

import { useRoleLabel } from "../../auth/roles";
import { useTranslation } from "../../i18n/runtime";
import { useRecordCatalog } from "../../records/catalog";
import { field } from "../../records/fields";
import { valueLabels } from "../../records/format";
import { addDays } from "../../time/school";
import { auditChanges } from "../audit";
import { usePermissionLabel } from "./usePermissionLabel";

export function useAuditPresentation(
  people: Record<string, string> = {},
  permissions: PermissionRead[] = [],
) {
  const { t, i18n } = useTranslation();
  const { resources } = useRecordCatalog();
  const roleLabel = useRoleLabel();
  const permissionLabel = usePermissionLabel(permissions);
  const commonFields = [
    field("username", t("access.username")),
    field("first_name", t("profile.firstName")),
    field("last_name", t("profile.lastName")),
    field("display_name", t("profile.displayName")),
    field("role_codes", t("access.role")),
    field("permission_codes", t("access.permissions")),
    field("is_active", t("access.active"), "boolean"),
    field("email", t("profile.email")),
    field("phone", t("profile.phone")),
    field("created_at", t("access.created"), "date-time"),
    field("updated_at", t("access.changedAt"), "date-time"),
    field("correction_reason", t("access.correctionReason")),
  ];
  const format = (
    definition: FieldDefinition,
    value: unknown,
    row: Row,
    resource?: ResourceDefinition,
  ): string => {
    if (value == null) return "—";
    if (Array.isArray(value))
      return value.map((item) => format(definition, item, row, resource)).join(", ");
    if (definition.reference)
      return definition.reference === "users"
        ? (people[String(value)] ?? t("records.referenceUnavailable"))
        : t("records.referenceUnavailable");
    if (definition.name === "role_codes") return roleLabel(String(value));
    if (definition.name === "permission_codes") return permissionLabel(String(value));
    const presentation = resource?.getValue?.(definition, row);
    if (presentation)
      return [presentation.description, presentation.label].filter(Boolean).join(" ");
    const option = definition.optionLabels?.[String(value)];
    if (option !== undefined) return option;
    if (typeof value === "boolean") return t(value ? "access.yes" : "access.no");
    if (
      ["date", "date-time"].includes(definition.type) &&
      typeof value === "string" &&
      Number.isFinite(Date.parse(value))
    ) {
      const date = definition.exclusiveEnd ? addDays(value, -1) : value;
      return new Intl.DateTimeFormat(i18n.resolvedLanguage, {
        timeZone: "Europe/Prague",
        dateStyle: "medium",
        ...(definition.type === "date-time" ? { timeStyle: "medium" } : {}),
      }).format(new Date(date));
    }
    if (typeof value === "number")
      return new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 20 }).format(
        value,
      );
    return valueLabels[String(value)] ?? String(value);
  };
  return {
    format,
    present: (event: AuditEventRead) => {
      const resource = resources.find((item) => item.id === event.entity_type);
      // metadata agendy maji prednost pred obecnymi nazvy uctu
      const definitions = [...commonFields, ...(resource?.readFields ?? [])];
      return { resource, ...auditChanges(event, definitions) };
    },
  };
}
