import type { AuditEventRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useState } from "react";

import { queryContent } from "../../api/query-content";
import { useRoleLabel } from "../../auth/roles";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { ValueGroup, ValueText } from "../../ui/layout/ValueText";
import { Link } from "../../ui/navigation/Link";
import { LoadMore, MoreRows } from "../../ui/navigation/LoadMore";
import { Dialog } from "../../ui/overlays/Dialog";
import { useAuditPresentation } from "../hooks/useAuditPresentation";
import { AuditChanges } from "./AuditChanges";

export function AuditPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<AuditEventRead | null>(null);
  const roleLabel = useRoleLabel();
  const { auditQuery, filtered, auditOffset, setAuditOffset, auditActors, auditScope } = model;
  const { present, format, eventTitle } = useAuditPresentation(
    auditActors.data,
    model.permissionsQuery.data,
  );
  const selectedDetails = selected && present(selected);
  const user = useAuthUser();
  const actorLabel = (event: AuditEventRead) =>
    event.actor_user_id === user?.id && user
      ? user.display_name || user.username
      : event.actor_user_id
        ? (auditActors.data?.[event.actor_user_id] ?? t("access.user"))
        : t("access.system");
  function eventInfo(event: AuditEventRead) {
    return (
      <ValueGroup className="panel-description">
        <ValueText>{actorLabel(event)}</ValueText>
        {event.actor_role_code && <ValueText>{roleLabel(event.actor_role_code)}</ValueText>}
        <DateText value={event.created_at} includeTime />
      </ValueGroup>
    );
  }
  return (
    <Panel className="ui-stack gap-3">
      <PanelHeader title={t("access.audit")} description={t("access.auditDescription")} />
      {(auditScope.entity || auditScope.record) && (
        <p>
          {t("access.auditScope")}{" "}
          <Link href="/app/settings/access?section=audit">{t("access.fullHistory")}</Link>
        </p>
      )}
      <AsyncList
        state={queryContent(auditQuery, (rows) =>
          filtered ? rows.slice(0, auditOffset + 50) : rows,
        )}
        onRetry={() => auditQuery.refetch()}
        label={t("access.audit")}
        className="ui-plain-list"
        empty={<EmptyState title={t("access.noAudit")} />}
        getKey={(event) => event.id}
      >
        {(value) => {
          if (value.status === "loading") return <RecordRow pending />;
          const event = value.data;
          return (
            <RecordRow
              title={eventTitle(event)}
              open={{ label: t("access.showChange"), onClick: () => setSelected(event) }}
            >
              {eventInfo(event)}
            </RecordRow>
          );
        }}
      </AsyncList>
      {filtered ? (
        <MoreRows
          offset={auditOffset}
          total={auditQuery.data?.length ?? 0}
          pageSize={50}
          onChange={setAuditOffset}
        />
      ) : (
        <LoadMore {...auditQuery.continuation} />
      )}
      {selected && selectedDetails && (
        <Dialog
          open
          title={eventTitle(selected)}
          onClose={() => setSelected(null)}
          showCancel
          size={selectedDetails.visible.length ? "wide" : "standard"}
        >
          <div className="ui-stack">
            {eventInfo(selected)}
            <AuditChanges event={selected} presentation={selectedDetails} format={format} />
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
