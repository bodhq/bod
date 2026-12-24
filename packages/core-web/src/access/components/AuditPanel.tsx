import type { AuditMetadata } from "../audit";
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
import { LoadMore } from "../../ui/navigation/LoadMore";
import { NavigationLink } from "../../ui/navigation/NavigationButton";
import { Dialog } from "../../ui/overlays/Dialog";
import { useAuditPresentation } from "../hooks/useAuditPresentation";
import { AuditChanges } from "./AuditChanges";

export function AuditPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string>();
  const roleLabel = useRoleLabel();
  const { auditQuery, auditActors, auditScope, canManageUsers } = model;
  const { eventTitle } = useAuditPresentation();
  const selected = auditQuery.data?.find((row) => row.id === selectedId);
  const { continuation } = auditQuery;
  const user = useAuthUser();
  const actorLabel = (event: AuditMetadata) =>
    event.actor_user_id === user?.id && user
      ? user.display_name || user.username
      : event.actor_user_id
        ? ((canManageUsers ? auditActors.data?.[event.actor_user_id] : undefined) ??
          t("access.user"))
        : t("access.system");
  function eventInfo(event: AuditMetadata) {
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
      <PanelHeader
        variant="page"
        title={t(auditScope.entity || auditScope.record ? "access.auditScope" : "access.audit")}
        description={t("access.auditDescription")}
        actions={
          (auditScope.entity || auditScope.record) && (
            <NavigationLink href="/app/settings/access?section=audit">
              {t("access.fullHistory")}
            </NavigationLink>
          )
        }
      />
      <AsyncList
        state={queryContent(auditQuery)}
        onRetry={() => auditQuery.refetch()}
        label={t("access.audit")}
        className="ui-plain-list"
        empty={
          continuation.hasMore ? (
            <p role="status">{t("access.searchingHistory", { count: continuation.loaded })}</p>
          ) : (
            <EmptyState title={t("access.noAudit")} />
          )
        }
        getKey={(event) => event.id}
      >
        {(value) => {
          if (value.status === "loading") return <RecordRow pending />;
          const event = value.data;
          return (
            <RecordRow
              title={eventTitle(event)}
              open={{ label: t("access.showChange"), onClick: () => setSelectedId(event.id) }}
            >
              {eventInfo(event)}
            </RecordRow>
          );
        }}
      </AsyncList>
      {auditQuery.isSuccess && <LoadMore {...continuation} />}
      {selected && (
        <Dialog
          open
          title={eventTitle(selected)}
          onClose={() => setSelectedId(undefined)}
          showCancel
        >
          <div className="ui-stack">
            {eventInfo(selected)}
            <AuditChanges event={selected} />
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
