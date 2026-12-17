import type { AuditEventRead, PermissionRead } from "@bod/api-client/types.gen";
import type { FieldDefinition, ResourceDefinition, Row } from "../../records/types";

import { useRoleLabel } from "../../auth/roles";
import { type MessageReference, messageLabel, useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { useRecordCatalog } from "../../records/catalog";
import { field } from "../../records/fields";
import { valueLabels } from "../../records/format";
import { schoolTimeZone } from "../../system/runtime";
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
        timeZone: definition.type === "date-time" ? schoolTimeZone() : "UTC",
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
  const resourceFor = (event: AuditEventRead) =>
    resources.find((item) => item.id === event.entity_type);
  const titles = useExtension<Record<string, MessageReference>>("access.audit-titles");
  const accountEvents: Record<string, string> = {
    "admin.bootstrapped": t("access.history.initialAdmin"),
    "password.changed": t("access.history.passwordChanged"),
    "password.reset": t("access.history.passwordReset"),
    "user.created": t("access.history.accountCreated"),
    "user.updated": t("access.history.accountUpdated"),
    "user.deleted": t("access.history.accountDeleted"),
    "role.created": t("access.history.roleCreated"),
    "role.updated": t("access.history.roleUpdated"),
    "role.deleted": t("access.history.roleDeleted"),
  };
  const operations: Record<string, string> = {
    created: t("access.created"),
    create: t("access.created"),
    insert: t("access.created"),
    updated: t("access.updated"),
    update: t("access.updated"),
    patch: t("access.updated"),
    deleted: t("access.deleted"),
    delete: t("access.deleted"),
    login: t("access.login"),
    logout: t("access.logout"),
  };
  const entities: Record<string, string> = {
    users: t("access.account"),
    roles: t("access.role"),
    sessions: t("access.login"),
  };
  function eventTitle(event: AuditEventRead) {
    const code = event.event_code;
    const accountTitle = Object.hasOwn(accountEvents, code) ? accountEvents[code] : undefined;
    if (accountTitle) return accountTitle;
    const reference = titles && Object.hasOwn(titles, code) ? titles[code] : undefined;
    if (reference) return messageLabel(reference);
    const resource = resourceFor(event)?.title ?? entities[event.entity_type] ?? t("access.record");
    const action = operations[event.operation.toLowerCase()] ?? t("access.change");
    return t("access.history.eventSummary", { resource, action });
  }
  return {
    format,
    eventTitle,
    present: (event: AuditEventRead) => {
      const resource = resourceFor(event);
      // metadata agendy maji prednost pred obecnymi nazvy uctu
      const definitions = [...commonFields, ...(resource?.readFields ?? [])];
      return { resource, ...auditChanges(event, definitions) };
    },
  };
}
