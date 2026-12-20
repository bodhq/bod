import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { RecordRow } from "../../ui/layout/RecordRow";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { notificationsApi } from "../api";
import { BrowserAlerts, DeliveryHistory } from "./BrowserAlerts";

export function NotificationDevices({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const confirm = useConfirm();
  const devices = useQuery({
    queryKey: ["notifications", "devices"],
    queryFn: ({ signal }) => notificationsApi.devices(signal),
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
    <>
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
    </>
  );
}
