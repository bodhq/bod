import type { PreferenceWrite } from "@bod/api-client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, MonitorSmartphone } from "lucide-react";
import { useState } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { useAuthStore } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { SwitchField } from "../../ui/forms/Switch";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { SettingsBrowser, SettingsList } from "../../ui/layout/Settings";
import { observeScrollEdges } from "../../ui/navigation/scroll-edges";
import { searchText } from "../../ui/search";
import { notificationsApi } from "../api";
import { NotificationDevices } from "./NotificationDevices";

const preferenceKey = ["notifications", "preferences"] as const;

function NotificationSetting({
  item,
  label,
  canEdit,
}: {
  item: PreferenceWrite;
  label: string;
  canEdit: boolean;
}) {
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
    <div>
      <SwitchField
        id={`notification-${item.event_type}`}
        label={label}
        checked={save.isPending ? save.variables.enabled : item.enabled}
        disabled={!canEdit || save.isPending}
        onChange={(enabled) => save.mutate({ event_type: item.event_type, enabled })}
      />
      {save.isError && <ErrorState error={save.error} />}
    </div>
  );
}

export function NotificationPreferences() {
  const canEdit = usePermissions()("profile.self.update");
  const [selected, setSelected] = useState("");
  const [filter, setFilter] = useState("");
  const { t } = useTranslation();
  const presentation = useExtension("notifications.presentation");

  const preferences = useQuery({
    queryKey: preferenceKey,
    queryFn: ({ signal }) => notificationsApi.preferences(signal),
  });

  const term = searchText(filter.trim());
  const groups = new Map<string, { item: PreferenceWrite; label: string }[]>();
  for (const item of preferences.data ?? []) {
    const group = presentation?.group?.(item.event_type) ?? t("notifications.other");
    const label = presentation?.title(item.event_type) ?? t("notifications.generic");

    const entries = groups.get(group) ?? [];
    entries.push({ item, label });
    groups.set(group, entries);
  }
  const categories = Array.from(groups, ([label, entries]) => ({
    label,
    value: entries[0]?.item.event_type ?? label,
    description: t("notifications.enabledCount", {
      enabled: entries.filter(({ item }) => item.enabled).length,
      total: entries.length,
    }),
    entries: entries.filter(
      (entry) => !term || searchText(`${label} ${entry.label}`).includes(term),
    ),
  }));
  const deviceLabel = t("notifications.devices");
  const options = [
    ...categories.map(({ label, value, description }) => {
      const Icon = presentation?.icon?.(value) ?? Bell;
      return { label, value, description, icon: <Icon size={18} aria-hidden="true" /> };
    }),
    {
      value: "devices",
      label: deviceLabel,
      description: t("notifications.deviceHint"),
      icon: <MonitorSmartphone size={18} aria-hidden="true" />,
    },
  ];
  const active = options.some((item) => item.value === selected)
    ? selected
    : (categories[0]?.value ?? "devices");
  const results = categories.filter((group) =>
    term ? group.entries.length > 0 : group.value === active,
  );
  const showDevices =
    !preferences.isPending &&
    (term ? searchText(deviceLabel).includes(term) : active === "devices");

  const content = (
    <>
      {preferences.isPending ? (
        <LoadingState />
      ) : preferences.isError ? (
        <ErrorState error={preferences.error} onRetry={preferences.refetch} />
      ) : !results.length && (!showDevices || (!term && !categories.length)) ? (
        <EmptyState title={t(term ? "notifications.noMatch" : "notifications.noSettings")} />
      ) : null}
      {results.map((group) => (
        <section key={group.value} className="ui-stack" data-compact="true">
          {term && <PanelHeader level="h2" title={group.label} />}
          <SettingsList>
            {group.entries.map(({ item, label }) => (
              <NotificationSetting
                canEdit={canEdit}
                key={item.event_type}
                item={item}
                label={label}
              />
            ))}
          </SettingsList>
        </section>
      ))}
      {showDevices && (
        <section className="ui-stack">
          {(term || !categories.length) && <PanelHeader level="h2" title={deviceLabel} />}
          <NotificationDevices canEdit={canEdit} />
        </section>
      )}
    </>
  );
  return (
    <Panel stack>
      <SettingsBrowser
        label={t("notifications.preferences")}
        options={options}
        value={active}
        onChange={setSelected}
        filtering={!!term || !categories.length}
        search={
          <Input
            type="search"
            aria-label={t("notifications.search")}
            placeholder={t("notifications.search")}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        }
      >
        <div
          ref={observeScrollEdges}
          className="inbox-options ui-stack"
          data-compact="true"
          key={term ? "search" : active}
        >
          {!preferences.isPending && !preferences.isError && (
            <p className="field-description">
              {t(canEdit ? "notifications.preferenceHint" : "notifications.preferencesReadOnly")}
            </p>
          )}
          {content}
        </div>
      </SettingsBrowser>
    </Panel>
  );
}
