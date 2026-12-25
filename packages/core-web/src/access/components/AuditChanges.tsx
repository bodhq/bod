import type { AuditMetadata } from "../audit";

import { useTranslation } from "../../i18n/runtime";
import { useSearchParams } from "../../routing";
import { DetailList } from "../../ui/layout/Detail";
import { DisclosureSummary } from "../../ui/layout/DisclosureSummary";
import { SectionLink } from "../../ui/navigation/Link";

export function AuditChanges({ event }: { event: AuditMetadata }) {
  const { t } = useTranslation();
  const params = useSearchParams();
  const record = event.entity_id;
  const scoped = params.get("record") === record && params.get("entity") === event.entity_type;
  const query = new URLSearchParams({
    section: "audit",
    entity: event.entity_type,
    record: record ?? "",
  });
  return (
    <>
      <DetailList
        items={[
          {
            key: "event",
            label: t("access.eventLabel"),
            value: <code className="break-all">{event.event_code}</code>,
          },
          {
            key: "record",
            label: t("access.recordLabel"),
            value: <code className="break-all">{event.entity_type}</code>,
          },
          ...(record
            ? [
                {
                  key: "id",
                  label: t("access.recordId"),
                  value: <code className="break-all">{record}</code>,
                },
              ]
            : []),
        ]}
      />
      {record && !scoped && (
        <SectionLink href={`/app/settings/access?${query}`}>{t("access.auditScope")}</SectionLink>
      )}
      <details>
        <DisclosureSummary>{t("access.technicalDetails")}</DisclosureSummary>
        <DetailList
          items={[
            {
              key: "eventId",
              label: t("access.eventId"),
              value: <code className="break-all">{event.id}</code>,
            },
            {
              key: "operation",
              label: t("access.operation"),
              value: <code className="break-all">{event.operation}</code>,
            },
            {
              key: "actor",
              label: t("access.userLabel"),
              value: event.actor_user_id ? (
                <code className="break-all">{event.actor_user_id}</code>
              ) : (
                t("access.system")
              ),
            },
          ]}
        />
      </details>
    </>
  );
}
