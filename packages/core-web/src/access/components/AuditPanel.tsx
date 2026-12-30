import type { useAccessManagement } from "../hooks/useAccessManagement";

import { useState } from "react";

import { queryContent } from "../../api/query-content";
import { useRoleLabel } from "../../auth/roles";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { DateText } from "../../time/components/DateText";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { Checkbox } from "../../ui/forms/Checkbox";
import { Stack } from "../../ui/layout/Flow";
import { Panel, PanelHeader, PanelToolbar } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { ValueGroup, ValueText } from "../../ui/layout/ValueText";
import { LoadMore } from "../../ui/navigation/LoadMore";
import { NavigationLink } from "../../ui/navigation/NavigationButton";
import { Dialog } from "../../ui/overlays/Dialog";
import { type AuditMetadata, isProfileEvent } from "../audit";
import { useAuditPresentation } from "../hooks/useAuditPresentation";
import { AuditChanges } from "./AuditChanges";

export function AuditPanel({ model }: { model: ReturnType<typeof useAccessManagement> }) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string>();
  const roleLabel = useRoleLabel();
  const { auditQuery, auditActors, auditScope, canManageUsers } = model;
  const { eventTitle } = useAuditPresentation();
  const [profilesOnly, setProfilesOnly] = useState(false);
  const showFilter = !auditScope.entity || auditScope.entity === "users";
  const [includeText, setIncludeText] = useState(false);
  const corrections = useExtension("access.correction-events");
  const devices = "notification_push_devices";
  const showText =
    !auditScope.entity ||
    auditScope.entity === devices ||
    !!(corrections && Object.hasOwn(corrections, auditScope.entity));
  const isTextEvent = (row: AuditMetadata) =>
    row.entity_type === devices
      ? row.event_code === "notifications.push_device_registered"
      : !!(
          corrections &&
          Object.hasOwn(corrections, row.entity_type) &&
          corrections[row.entity_type]?.includes(row.event_code)
        );
  const profiles = showFilter && profilesOnly;
  const texts = showText && includeText;
  const filtering = profiles || texts;
  const rows = filtering
    ? auditQuery.data?.filter(
        (row) => (profiles && isProfileEvent(row)) || (texts && isTextEvent(row)),
      )
    : auditQuery.data;
  const selected = rows?.find((row) => row.id === selectedId);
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
    <Panel stack="compact">
      <PanelHeader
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
      {(showFilter || showText) && (
        <PanelToolbar>
          {showFilter && (
            <Checkbox
              label={t("access.profileFilter")}
              checked={profilesOnly}
              onChange={(event) => setProfilesOnly(event.target.checked)}
            />
          )}
          {showText && (
            <Checkbox
              label={t("access.textFilter")}
              checked={includeText}
              onChange={(event) => setIncludeText(event.target.checked)}
            />
          )}
        </PanelToolbar>
      )}
      {filtering && rows && (
        <p role="status" className="panel-description">
          {t("access.profileCount", { matches: rows.length, total: auditQuery.data?.length ?? 0 })}{" "}
          {profiles && t("access.profileStorage")} {texts && t("access.textStorage")}
        </p>
      )}
      <AsyncList
        state={queryContent({ ...auditQuery, data: rows })}
        onRetry={() => auditQuery.refetch()}
        label={t("access.audit")}
        className="ui-plain-list"
        empty={
          continuation.hasMore ? (
            <p role="status">{t("access.searchingHistory", { count: continuation.loaded })}</p>
          ) : (
            <EmptyState title={t(filtering ? "access.noMatches" : "access.noAudit")} />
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
          <Stack>
            {eventInfo(selected)}
            {isProfileEvent(selected) && (
              <p className="panel-description">{t("access.profileStorage")}</p>
            )}
            {isTextEvent(selected) && (
              <p className="panel-description">{t("access.textStorage")}</p>
            )}
            <AuditChanges event={selected} />
          </Stack>
        </Dialog>
      )}
    </Panel>
  );
}
