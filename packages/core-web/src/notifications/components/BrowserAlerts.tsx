import { zPushDeviceCreate } from "@bod/api-client/zod.gen";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { usePagedRows } from "../../api/hooks/usePageSeries";
import { useAuthStore } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { Badge } from "../../ui/feedback/Badge";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { Stack } from "../../ui/layout/Flow";
import { LoadMore } from "../../ui/navigation/LoadMore";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { deliveryPageSize, notificationsApi } from "../api";

async function registerBrowser(key: string, title: string) {
  const registration = await navigator.serviceWorker.register(
    `/push-worker.js?title=${encodeURIComponent(title)}`,
    { scope: "/push/" },
  );
  const installing = registration.installing ?? registration.waiting;
  if (!registration.active && installing)
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        if (installing.state === "activated") resolve();
        else if (installing.state === "redundant") reject(new Error());
        else return;
        installing.removeEventListener("statechange", check);
      };
      installing.addEventListener("statechange", check);
      check();
    });
  const applicationServerKey = Uint8Array.from(
    atob(key.replace(/-/g, "+").replace(/_/g, "/")),
    (char) => char.charCodeAt(0),
  );
  return registration.pushManager.subscribe({ applicationServerKey, userVisibleOnly: true });
}

export function BrowserAlerts({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [label, setLabel] = useState("");
  const config = useQuery({
    queryKey: ["notifications", "push-config"],
    queryFn: ({ signal }) => notificationsApi.pushConfig(signal),
  });
  const key = config.data?.vapid_public_key;
  const register = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      if (!key || !canEdit || !config.data?.delivery_available || !label.trim()) return;
      const version = useAuthStore.getState().sessionVersion;
      if ((await Notification.requestPermission()) !== "granted")
        throw new Error(t("notifications.denied"));
      const subscription = await registerBrowser(key, t("notifications.generic"));
      const keys = subscription.toJSON().keys;
      if (!keys?.p256dh || !keys.auth || version !== useAuthStore.getState().sessionVersion)
        throw new Error(t("notifications.failedSetup"));
      return notificationsApi.register({
        command_id: crypto.randomUUID(),
        label: label.trim(),
        endpoint: subscription.endpoint,
        auth: keys.auth,
        p256dh: keys.p256dh,
      });
    },
    onSuccess: async (result) => {
      if (result) {
        setLabel("");
        await client.invalidateQueries({ queryKey: ["notifications", "devices"] });
      }
    },
  });
  if (config.error) return <ErrorState error={config.error} onRetry={config.refetch} />;
  if (!config.data) return <LoadingState layout="inline" />;
  if (!config.data.delivery_available || !key) return <p>{t("notifications.pushUnavailable")}</p>;
  if (!canEdit) return null;
  if (
    !window.isSecureContext ||
    !("Notification" in window) ||
    !("PushManager" in window) ||
    !("serviceWorker" in navigator)
  )
    return <p>{t("notifications.unsupported")}</p>;
  if (Notification.permission === "denied") return <p>{t("notifications.denied")}</p>;
  return (
    <Stack>
      <Input
        label={t("notifications.deviceName")}
        description={t("notifications.labelAudit")}
        maxLength={zPushDeviceCreate.shape.label.maxLength ?? undefined}
        disabled={register.isPending}
        value={label}
        onChange={(event) => {
          register.reset();
          setLabel(event.target.value);
        }}
      />
      <div className="page-actions">
        <Button
          type="button"
          disabled={
            !zPushDeviceCreate.shape.label.safeParse(label.trim()).success || config.isFetching
          }
          isLoading={register.isPending}
          onClick={() => register.mutate()}
        >
          {t("notifications.enable")}
        </Button>
      </div>
      {register.isSuccess && <p role="status">{t("notifications.enabled")}</p>}
      {register.isError && (
        <ErrorState title={t("notifications.failedSetup")} error={register.error} />
      )}
    </Stack>
  );
}

export function DeliveryHistory({ id }: { id: string }) {
  const { t } = useTranslation();
  const [open, toggle] = useState(false);

  const list = usePagedRows(
    (offset) => ({
      queryKey: ["notifications", "deliveries", id, offset],
      enabled: open,
      gcTime: 0,
      queryFn: ({ signal }) => notificationsApi.deliveries(id, offset, signal),
    }),
    deliveryPageSize,
  );
  return (
    <Stack spacing="compact">
      <div>
        <NavigationButton size="default" aria-expanded={open} onClick={() => toggle(!open)}>
          {t("notifications.history")}
        </NavigationButton>
      </div>
      {open &&
        (list.error ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : !list.data ? (
          <LoadingState layout="inline" />
        ) : (
          <>
            {!list.data.length && <p>{t("notifications.noDelivery")}</p>}
            {list.data.map((row) => (
              <div key={row.id}>
                <Badge
                  kind="status"
                  tone={
                    row.status === "failed"
                      ? "danger"
                      : row.status === "accepted"
                        ? "success"
                        : row.status === "sending"
                          ? "info"
                          : "neutral"
                  }
                >
                  {t(`notifications.delivery.${row.status}` as const)}
                </Badge>{" "}
                <DateText value={row.finished_at ?? row.available_at} includeTime />{" "}
                {t("notifications.attempts", { count: row.attempts })}
              </div>
            ))}
            <LoadMore {...list.continuation} />
          </>
        ))}
    </Stack>
  );
}
