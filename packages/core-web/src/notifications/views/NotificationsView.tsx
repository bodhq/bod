import { Bell, ClipboardCheck, Settings } from "lucide-react";
import { lazy, Suspense, useState } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { useQueryValue } from "../../hooks/useQueryValue";
import { useTranslation } from "../../i18n/runtime";
import { schoolDay, timeLabel } from "../../time/school";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { ModuleLayout } from "../../ui/layout/Page";
import { Panel } from "../../ui/layout/Panel";
import { RecordRow } from "../../ui/layout/RecordRow";
import { SettingsPending } from "../../ui/layout/Settings";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { ViewSwitcher } from "../../ui/navigation/ViewSwitcher";
import {
  InboxDay,
  InboxPending,
  MarkInboxRead,
  NotificationFeed,
} from "../components/NotificationFeed";
import { useInbox } from "../hooks/useInbox";
import { useWorkOverview } from "../hooks/useWorkOverview";

const NotificationPreferences = lazy(async () => ({
  default: (await import("../components/NotificationPreferences")).NotificationPreferences,
}));

export function NotificationsView() {
  const { t } = useTranslation();
  const can = usePermissions();

  const [tab, setTab] = useQueryValue("tab", "inbox");
  const [unread, setUnread] = useState(false);
  const [before, setBefore] = useState<number>();
  const model = useInbox({ enabled: can("profile.self.read") && tab === "inbox", unread, before });
  const { inbox, summary } = model;
  const { work, href: workHref } = useWorkOverview(tab === "work");
  const deadlines =
    work.data?.providers
      .flatMap(({ items }) => items)
      .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at)) ?? [];
  const heading =
    tab === "preferences"
      ? t("notifications.preferences")
      : tab === "work"
        ? t("notifications.work")
        : t("notifications.title");
  const navigation = (
    <ViewSwitcher
      label={t("notifications.title")}
      value={tab}
      onChange={setTab}
      items={[
        { id: "inbox", title: t("notifications.title"), icon: Bell },
        { id: "work", title: t("notifications.work"), icon: ClipboardCheck },
        {
          id: "preferences",
          title: t("notifications.preferences"),
          mobileTitle: t("notifications.preferencesShort"),
          icon: Settings,
        },
      ]}
    />
  );
  if (!can("profile.self.read"))
    return (
      <ModuleLayout
        showTitle
        title={t("notifications.title")}
        description={t("notifications.inboxHint")}
      >
        <EmptyState title={t("notifications.unavailable")} />
      </ModuleLayout>
    );
  return (
    <ModuleLayout
      className="notification-center"
      showTitle
      title={heading}
      description={t(
        tab === "preferences"
          ? "notifications.preferencesHint"
          : tab === "work"
            ? "notifications.workHint"
            : "notifications.inboxHint",
      )}
      navigation={navigation}
      contentKey={tab}
    >
      {tab === "preferences" ? (
        <Suspense fallback={<SettingsPending />}>
          <NotificationPreferences />
        </Suspense>
      ) : tab === "work" ? (
        <Panel stack surface="card">
          {work.isPending ? (
            <InboxPending />
          ) : work.isError ? (
            <ErrorState error={work.error} onRetry={work.refetch} />
          ) : !deadlines.length ? (
            <EmptyState title={t("notifications.noWork")} />
          ) : (
            <>
              {work.data.providers.some((provider) => provider.truncated) && (
                <p>{t("notifications.truncated")}</p>
              )}
              {Object.entries(Object.groupBy(deadlines, (item) => schoolDay(item.due_at))).map(
                ([day, items]) => (
                  <section key={day} className="inbox-feed">
                    <InboxDay day={day} />
                    <ul className="ui-plain-list">
                      {items?.map((item) => {
                        const href = workHref(item);
                        return (
                          <RecordRow
                            key={`${item.source_type}:${item.source_id}`}
                            title={item.title}
                            {...(item.action_available && href
                              ? { open: { label: t("notifications.open"), href } }
                              : {})}
                          >
                            <time dateTime={item.due_at}>{timeLabel(item.due_at)}</time>
                          </RecordRow>
                        );
                      })}
                    </ul>
                  </section>
                ),
              )}
            </>
          )}
        </Panel>
      ) : (
        <>
          <div className="ui-filter-surface inbox-tools">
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
                { value: "all", label: t("notifications.filterAll") },
                { value: "unread", label: t("notifications.unread") },
              ]}
            />
            <span className="inbox-summary text-sm" role="status">
              {summary}
            </span>
            <MarkInboxRead model={model} />
          </div>
          <Panel stack surface="card">
            <NotificationFeed
              model={model}
              empty={t(
                before != null || (inbox.data?.unread_count ?? 0) > 0
                  ? "notifications.noMore"
                  : unread
                    ? "notifications.allRead"
                    : "notifications.empty",
              )}
            />
            {(before != null || inbox.data?.next_before_sequence != null) && (
              <div className="page-actions">
                {before != null && (
                  <NavigationButton size="default" onClick={() => setBefore(undefined)}>
                    {t("notifications.newest")}
                  </NavigationButton>
                )}
                {inbox.data?.next_before_sequence != null && (
                  <NavigationButton
                    size="default"
                    disabled={inbox.isFetching}
                    onClick={() => setBefore(inbox.data?.next_before_sequence ?? undefined)}
                  >
                    {t("notifications.older")}
                  </NavigationButton>
                )}
              </div>
            )}
          </Panel>
        </>
      )}
    </ModuleLayout>
  );
}
