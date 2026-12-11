import type { NotificationPresentation } from "../presentation";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { DateText } from "../../time/DateText";
import { Button } from "../../ui/actions/Button";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SwitchField } from "../../ui/forms/Switch";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { notificationsApi } from "../api";

export function NotificationPreferences() {
  const { t } = useTranslation();
  const presentation = useExtension<NotificationPresentation>("notifications.presentation");
  const client = useQueryClient();
  const confirm = useConfirm();
  const preferences = useQuery({
    queryKey: ["notifications", "preferences"],
    queryFn: ({ signal }) => notificationsApi.preferences(signal),
  });
  const devices = useQuery({
    queryKey: ["notifications", "devices"],
    queryFn: ({ signal }) => notificationsApi.devices(signal),
  });
  const save = useMutation({
    mutationFn: notificationsApi.preference,
    retry: false,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["notifications", "preferences"] });
    },
  });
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
        <PanelHeader title={t("notifications.preferences")} />
        {preferences.isPending ? (
          <LoadingState />
        ) : preferences.isError ? (
          <ErrorState error={preferences.error} onRetry={preferences.refetch} />
        ) : (
          preferences.data.map((item) => (
            <SwitchField
              key={item.event_type}
              id={`notification-${item.event_type}`}
              label={presentation?.title(item.event_type) ?? t("notifications.generic")}
              checked={item.enabled}
              disabled={save.isPending || preferences.isFetching}
              onChange={(enabled) => save.mutate({ event_type: item.event_type, enabled })}
            />
          ))
        )}
        {save.isError && <ErrorState error={save.error} />}
      </Panel>
      <Panel className="ui-stack">
        <PanelHeader
          title={t("notifications.devices")}
          description={t("notifications.pushUnavailable")}
        />
        {devices.isPending ? (
          <LoadingState />
        ) : devices.isError ? (
          <ErrorState error={devices.error} onRetry={devices.refetch} />
        ) : !devices.data.some((item) => !item.revoked_at) ? (
          <EmptyState title={t("notifications.noDevices")} />
        ) : (
          <ul className="ui-plain-list">
            {devices.data
              .filter((item) => !item.revoked_at)
              .map((item) => (
                <RecordRow
                  key={item.id}
                  title={item.label}
                  actions={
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
                  }
                >
                  <DateText value={item.created_at} includeTime />
                </RecordRow>
              ))}
          </ul>
        )}
        {revoke.isError && <ErrorState error={revoke.error} />}
      </Panel>
    </div>
  );
}
