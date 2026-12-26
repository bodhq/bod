import { useQuery } from "@tanstack/react-query";
import { Bell, ClipboardCheck, Settings } from "lucide-react";
import { lazy, Suspense, useState } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { useQueryValue } from "../../hooks/useQueryValue";
import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { ModuleLayout } from "../../ui/layout/Page";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { NavigationLink } from "../../ui/navigation/NavigationButton";
import { ViewSwitcher } from "../../ui/navigation/ViewSwitcher";
import { notificationsApi } from "../api";
import { NotificationMeta } from "../components/NotificationMeta";
import { useInbox } from "../hooks/useInbox";

const NotificationPreferences = lazy(async () => ({
  default: (await import("../components/NotificationPreferences")).NotificationPreferences,
}));

export function NotificationsView() {
  const { t } = useTranslation();
  const can = usePermissions();

  const [tab, setTab] = useQueryValue("tab", "inbox");
  const [unread, setUnread] = useState(false);
  const [before, setBefore] = useState<number>();
  const {
    inbox,
    read,
    summary,
    canMarkAll,
    markAll,
    markRead,
    href: itemHref,
    title,
    presentation,
  } = useInbox({ enabled: can("profile.self.read") && tab === "inbox", unread, before });
  const work = useQuery({
    queryKey: ["notifications", "work"],
    queryFn: ({ signal }) => notificationsApi.work(signal),
    enabled: can("profile.self.read") && tab === "work",
  });
  const navigation = (
    <ViewSwitcher
      label={t("notifications.title")}
      value={tab}
      onChange={setTab}
      items={[
        { id: "inbox", title: t("notifications.title"), icon: Bell },
        { id: "work", title: t("notifications.work"), icon: ClipboardCheck },
        { id: "preferences", title: t("notifications.preferences"), icon: Settings },
      ]}
    />
  );
  if (!can("profile.self.read"))
    return (
      <ModuleLayout title={t("notifications.title")}>
        <EmptyState title={t("notifications.unavailable")} />
      </ModuleLayout>
    );
  return (
    <ModuleLayout title={t("notifications.title")} navigation={navigation}>
      {tab === "preferences" ? (
        <Suspense fallback={<LoadingState />}>
          <NotificationPreferences />
        </Suspense>
      ) : tab === "work" ? (
        <Panel className="ui-stack">
          <PanelHeader title={t("notifications.work")} />
          {work.isPending ? (
            <LoadingState />
          ) : work.isError ? (
            <ErrorState error={work.error} onRetry={work.refetch} />
          ) : !work.data.providers.some((provider) => provider.items.length) ? (
            <EmptyState title={t("notifications.noWork")} />
          ) : (
            work.data.providers.map((provider) => (
              <div key={provider.provider} className="ui-stack">
                {provider.truncated && <p>{t("notifications.truncated")}</p>}
                <ul className="ui-plain-list">
                  {provider.items.map((item) => {
                    const href =
                      presentation?.workHref?.(item) ??
                      presentation?.href(item.source_type, item.source_id);
                    return (
                      <RecordRow
                        key={`${item.source_type}:${item.source_id}`}
                        title={item.title}
                        actions={
                          item.action_available && href ? (
                            <NavigationLink href={href}>{t("notifications.open")}</NavigationLink>
                          ) : undefined
                        }
                      >
                        <DateText value={item.due_at} includeTime />
                      </RecordRow>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </Panel>
      ) : (
        <Panel className="ui-stack">
          <PanelHeader
            title={t("notifications.title")}
            description={inbox.data?.items.length || before != null ? summary : undefined}
            actions={
              <Button variant="secondary" disabled={!canMarkAll} onClick={markAll}>
                {t("notifications.markAllRead")}
              </Button>
            }
          />
          <ChoiceGroup
            variant="filter"
            stretch={false}
            label={t("notifications.all")}
            value={unread ? "unread" : "all"}
            onChange={(value) => {
              setUnread(value === "unread");
              setBefore(undefined);
            }}
            options={[
              { value: "all", label: t("notifications.all") },
              { value: "unread", label: t("notifications.unread") },
            ]}
          />
          {inbox.isPending ? (
            <LoadingState />
          ) : inbox.isError ? (
            <ErrorState error={inbox.error} onRetry={inbox.refetch} />
          ) : !inbox.data.items.length ? (
            <EmptyState
              title={t(
                before != null || inbox.data.unread_count > 0
                  ? "notifications.noMore"
                  : unread
                    ? "notifications.allRead"
                    : "notifications.empty",
              )}
              icon={<Bell />}
            />
          ) : (
            <ul className="ui-plain-list">
              {inbox.data.items.map((item) => {
                const href = itemHref(item);
                return (
                  <RecordRow
                    key={item.id}
                    title={title(item)}
                    actions={
                      <>
                        {href && (
                          <NavigationLink href={href}>{t("notifications.open")}</NavigationLink>
                        )}
                        {!item.read_at && (
                          <Button
                            variant="secondary"
                            disabled={read.isPending}
                            onClick={() => markRead(item)}
                          >
                            {t("notifications.markRead")}
                          </Button>
                        )}
                      </>
                    }
                  >
                    <NotificationMeta item={item} />
                  </RecordRow>
                );
              })}
            </ul>
          )}
          {read.isError && <ErrorState error={read.error} />}
          <div className="page-actions">
            {before != null && (
              <Button variant="secondary" onClick={() => setBefore(undefined)}>
                {t("notifications.newest")}
              </Button>
            )}
            {inbox.data?.next_before_sequence != null && (
              <Button
                variant="secondary"
                disabled={inbox.isFetching}
                onClick={() => setBefore(inbox.data?.next_before_sequence ?? undefined)}
              >
                {t("notifications.older")}
              </Button>
            )}
          </div>
        </Panel>
      )}
    </ModuleLayout>
  );
}
