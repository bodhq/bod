import type { AuditEventRead } from "@bod/api-client/types.gen";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useState } from "react";

import { queryContent } from "../../api/query-content";
import { useRoleLabel } from "../../auth/roles";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { DateBadge } from "../../time/DateBadge";
import { Button } from "../../ui/actions/Button";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { Badge } from "../../ui/feedback/Badge";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { DetailHeader } from "../../ui/layout/Detail";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { Link } from "../../ui/navigation/Link";
import { Pagination } from "../../ui/navigation/Pagination";
import { Dialog } from "../../ui/overlays/Dialog";
import { useAuditPresentation } from "../hooks/useAuditPresentation";
import { AuditChanges } from "./AuditChanges";

export function AuditPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<AuditEventRead | null>(null);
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
  const roleLabel = useRoleLabel();
  const { auditQuery, auditOffset, setAuditOffset, auditActors, auditScope } = model;
  const { present, format } = useAuditPresentation(auditActors.data, model.permissionsQuery.data);
  const user = useAuthUser();
  const actorLabel = (event: AuditEventRead) =>
    event.actor_user_id === user?.id && user
      ? user.display_name || user.username
      : event.actor_user_id
        ? (auditActors.data?.[event.actor_user_id] ?? t("access.user"))
        : t("access.system");
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("access.audit")} description={t("access.auditDescription")} />
      {(auditScope.entity || auditScope.record) && (
        <p>
          {t("access.auditScope")}{" "}
          <Link href="/app/settings/access?section=audit">{t("access.fullHistory")}</Link>
        </p>
      )}
      <AsyncList
        state={queryContent(auditQuery)}
        onRetry={() => auditQuery.refetch()}
        label={t("access.audit")}
        className="record-list ui-plain-list"
        empty={<EmptyState title={t("access.noAudit")} />}
        getKey={(event) => event.id}
      >
        {(value) => {
          const event = value.status === "ready" ? value.data : null;
          const presentation = event ? present(event) : null;
          const resource = presentation?.resource;
          return (
            <RecordRow
              title={
                event ? (
                  <>
                    {operations[event.operation.toLowerCase()] ?? t("access.change")}
                    {", "}
                    {resource?.title ?? entities[event.entity_type] ?? t("access.record")}
                  </>
                ) : (
                  <Skeleton variant="title" />
                )
              }
              metadata={
                event ? (
                  <>
                    <Badge kind="person">{actorLabel(event)}</Badge>
                    {event.actor_role_code && (
                      <Badge kind="role">{roleLabel(event.actor_role_code)}</Badge>
                    )}
                    <DateBadge value={event.created_at} />
                  </>
                ) : (
                  <>
                    <Skeleton variant="badge" />
                    <Skeleton variant="badge" />
                    <Skeleton variant="badge" />
                  </>
                )
              }
              actions={
                event && (
                  <Button variant="secondary" size="sm" onClick={() => setSelected(event)}>
                    {t("access.showChange")}
                  </Button>
                )
              }
            />
          );
        }}
      </AsyncList>
      <Pagination
        label={t("access.auditPagination")}
        offset={auditOffset}
        count={auditQuery.data?.length ?? 0}
        pending={auditQuery.isFetching}
        onChange={setAuditOffset}
      />
      {selected && (
        <Dialog
          open
          title={t("access.changeDetail")}
          onClose={() => setSelected(null)}
          showCancel
          size="wide"
        >
          <div className="ui-stack">
            <DetailHeader
              title={operations[selected.operation.toLowerCase()] ?? t("access.change")}
              metadata={
                <>
                  <Badge kind="person">{actorLabel(selected)}</Badge>
                  {selected.actor_role_code && (
                    <Badge kind="role">{roleLabel(selected.actor_role_code)}</Badge>
                  )}
                  <DateBadge value={selected.created_at} />
                </>
              }
            />
            <AuditChanges event={selected} presentation={present(selected)} format={format} />
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
