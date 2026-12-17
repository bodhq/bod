import type { PreferenceWrite } from "@bod/api-client";
import type { NotificationPresentation } from "../presentation";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { useAuthStore } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { SwitchField } from "../../ui/forms/Switch";
import { ContentColumns } from "../../ui/layout/ContentColumns";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { searchText } from "../../ui/search";
import { notificationsApi } from "../api";
import { BrowserAlerts, DeliveryHistory } from "./BrowserAlerts";

const preferenceKey = ["notifications", "preferences"] as const;

function NotificationSetting({ item, label }: { item: PreferenceWrite; label: string }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: notificationsApi.preference,
    retry: false,
    onMutate: () => useAuthStore.getState().sessionVersion,
    onSuccess: async (saved, _variables, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      await client.cancelQueries({ queryKey: preferenceKey, exact: true });
      if (version !== useAuthStore.getState().sessionVersion) return;
      client.setQueryData<PreferenceWrite[]>(preferenceKey, (previous) =>
        previous?.map((row) => (row.event_type === saved.event_type ? saved : row)),
      );
    },
  });
  return (
    <li>
      <SwitchField
        id={`notification-${item.event_type}`}
        label={label}
        checked={save.isPending ? save.variables.enabled : item.enabled}
        disabled={save.isPending}
        onChange={(enabled) => save.mutate({ event_type: item.event_type, enabled })}
      />
      {save.isError && <ErrorState error={save.error} />}
    </li>
  );
}

export function NotificationPreferences() {
  const canEdit = usePermissions()("profile.self.update");
  const [filter, setFilter] = useState("");
  const { t } = useTranslation();
  const presentation = useExtension<NotificationPresentation>("notifications.presentation");
  const client = useQueryClient();
  const confirm = useConfirm();
  const preferences = useQuery({
    queryKey: preferenceKey,
    queryFn: ({ signal }) => notificationsApi.preferences(signal),
  });
  const devices = useQuery({
    queryKey: ["notifications", "devices"],
    queryFn: ({ signal }) => notificationsApi.devices(signal),
  });
  const term = searchText(filter.trim());
  const groups = new Map<string, { item: PreferenceWrite; label: string }[]>();
  for (const item of preferences.data ?? []) {
    const group = presentation?.group?.(item.event_type) ?? t("notifications.other");
    const label = presentation?.title(item.event_type) ?? t("notifications.generic");
    if (term && !searchText(`${group} ${label}`).includes(term)) continue;
    const entries = groups.get(group) ?? [];
    entries.push({ item, label });
    groups.set(group, entries);
  }
  const revoke = useMutation({
    mutationFn: ({ id, commandId }: { id: string; commandId: string }) =>
      notificationsApi.revokeDevice(id, commandId),
    retry: false,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["notifications", "devices"] });
    },
  });
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={t("notifications.preferences")}
          description={t("notifications.preferenceHint")}
          actions={
            <Input
              type="search"
              aria-label={t("notifications.search")}
              placeholder={t("notifications.search")}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          }
        />
        {preferences.isPending ? (
          <LoadingState />
        ) : preferences.isError ? (
          <ErrorState error={preferences.error} onRetry={preferences.refetch} />
        ) : !groups.size ? (
          <EmptyState title={t(filter ? "notifications.noMatch" : "notifications.noSettings")} />
        ) : null}
      </Panel>
      {preferences.isSuccess && groups.size > 0 && (
        <ContentColumns>
          {Array.from(groups, ([group, entries]) => (
            <Panel key={group} className="ui-stack gap-2">
              <PanelHeader
                title={group}
                description={t("notifications.enabledCount", {
                  enabled: entries.filter(({ item }) => item.enabled).length,
                  total: entries.length,
                })}
              />
              <ul className="ui-setting-list">
                {entries.map(({ item, label }) => (
                  <NotificationSetting key={item.event_type} item={item} label={label} />
                ))}
              </ul>
            </Panel>
          ))}
        </ContentColumns>
      )}
      <Panel className="ui-stack">
        <PanelHeader title={t("notifications.devices")} />
        <BrowserAlerts canEdit={canEdit} />
        {devices.isPending ? (
          <LoadingState />
        ) : devices.isError ? (
          <ErrorState error={devices.error} onRetry={devices.refetch} />
        ) : !devices.data.some((item) => !item.revoked_at) ? (
          <p className="panel-description">{t("notifications.noDevices")}</p>
        ) : (
          <ul className="ui-plain-list">
            {devices.data
              .filter((item) => !item.revoked_at)
              .map((item) => (
                <RecordRow
                  key={item.id}
                  title={item.label}
                  actions={
                    canEdit && (
                      <Button
                        variant="secondary"
                        tone="danger"
                        disabled={revoke.isPending}
                        onClick={() => {
                          const commandId = crypto.randomUUID();
                          confirm({
                            title: t("notifications.revoke"),
                            description: t("notifications.revokeHint"),
                            confirmLabel: t("notifications.revoke"),
                            destructive: true,
                            onConfirm: () => revoke.mutateAsync({ id: item.id, commandId }),
                          });
                        }}
                      >
                        {t("notifications.revoke")}
                      </Button>
                    )
                  }
                >
                  <DateText value={item.created_at} includeTime />
                  <DeliveryHistory id={item.id} />
                </RecordRow>
              ))}
          </ul>
        )}
        {revoke.isError && <ErrorState error={revoke.error} />}
      </Panel>
    </div>
  );
}
