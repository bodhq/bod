import type { AuditMetadata } from "../audit";

import { messageLabel, useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { useRecordCatalog } from "../../records/catalog";

export function useAuditPresentation() {
  const { t } = useTranslation();
  const { resources } = useRecordCatalog();
  const resourceFor = (event: AuditMetadata) =>
    resources.find((item) => item.id === event.entity_type);
  const titles = useExtension("access.audit-titles");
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
  function eventTitle(event: AuditMetadata) {
    const code = event.event_code;
    const accountTitle = Object.hasOwn(accountEvents, code) ? accountEvents[code] : undefined;
    if (accountTitle) return accountTitle;
    const reference = titles && Object.hasOwn(titles, code) ? titles[code] : undefined;
    if (reference) return messageLabel(reference);
    const resource = resourceFor(event)?.title ?? entities[event.entity_type] ?? t("access.record");
    const action = operations[event.operation.toLowerCase()] ?? t("access.change");
    return t("access.history.eventSummary", { resource, action });
  }
  return { eventTitle };
}
