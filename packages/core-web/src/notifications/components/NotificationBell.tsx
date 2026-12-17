import type { NotificationPresentation } from "../presentation";

import { useQuery } from "@tanstack/react-query";
import { Bell, BellDot, CheckCheck, Settings } from "lucide-react";

import { useDomainCommand } from "../../api/hooks/useDomainCommand";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useAuthStore } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { useRouter } from "../../routing";
import { DateText } from "../../time/components/DateText";
import { ButtonLink } from "../../ui/actions/Button";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SelectionButton } from "../../ui/forms/SelectionButton";
import { PanelHeader } from "../../ui/layout/Panel";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { Popover } from "../../ui/overlays/Popover";
import { notificationsApi } from "../api";

export function NotificationBell({ className }: { className?: string }) {
  const can = usePermissions();
  const session = useAuthStore((state) => state.sessionVersion);
  if (!can("profile.self.read")) return null;
  return <InboxBell key={session} className={className} />;
}

function InboxBell({ className }: { className?: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const presentation = useExtension<NotificationPresentation>("notifications.presentation");
  const read = useDomainCommand("notifications");
  const inbox = useQuery({
    queryKey: ["notifications", "inbox", false, undefined],
    queryFn: ({ signal }) => notificationsApi.inbox(undefined, false, signal),
    refetchInterval: 60000,
  });
  const count = inbox.data?.unread_count ?? 0;
  return (
    <Popover
      lazy
      label={t("notifications.title")}
      trigger={(props) => (
        <NavigationButton
          {...props}
          className={className}
          aria-label={
            count
              ? `${t("notifications.title")}, ${t("notifications.unreadCount", { count })}`
              : t("notifications.title")
          }
          title={t("notifications.title")}
        >
          {count ? <BellDot size={18} /> : <Bell size={18} />}
        </NavigationButton>
      )}
    >
      {(close) => (
        <div className="ui-stack">
          <PanelHeader
            actionLayout="inline"
            title={t("notifications.title")}
            description={
              inbox.data
                ? count
                  ? t("notifications.unreadCount", { count })
                  : t("notifications.allRead")
                : undefined
            }
            actions={
              <>
                {count > 0 && (
                  <NavigationButton
                    aria-label={t("notifications.markAllRead")}
                    disabled={read.isPending || inbox.isFetching}
                    onClick={() =>
                      read.mutate({
                        path: "/api/v1/notifications/read",
                        body: { through_sequence: inbox.data?.items[0]?.sequence ?? 0 },
                      })
                    }
                  >
                    <CheckCheck size={18} />
                  </NavigationButton>
                )}
                <NavigationButton
                  aria-label={t("notifications.preferences")}
                  onClick={() => {
                    close();
                    router.push("/app/notifications?tab=preferences");
                  }}
                >
                  <Settings size={18} />
                </NavigationButton>
              </>
            }
          />
          {inbox.isPending ? (
            <LoadingState layout="inline" />
          ) : inbox.isError ? (
            <ErrorState error={inbox.error} onRetry={inbox.refetch} />
          ) : !inbox.data.items.length ? (
            <EmptyState title={t("notifications.empty")} icon={<Bell size={24} />} />
          ) : (
            <ul className="ui-plain-list ui-selection-list">
              {inbox.data.items.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <SelectionButton
                    selected={false}
                    onClick={() => {
                      if (!item.read_at)
                        read.mutate({ path: `/api/v1/notifications/${item.id}/read`, body: {} });
                      close();
                      router.push(
                        presentation?.href(
                          item.source_type,
                          item.source_id,
                          item.parameters,
                          item.event_type,
                        ) ?? "/app/notifications",
                      );
                    }}
                  >
                    <span className="ui-stack gap-1">
                      <strong>
                        {presentation?.title(item.event_type) ?? t("notifications.generic")}
                      </strong>
                      <DateText value={item.created_at} includeTime />
                      {!item.read_at && <span>{t("notifications.unread")}</span>}
                    </span>
                  </SelectionButton>
                </li>
              ))}
            </ul>
          )}
          {read.isError && <ErrorState error={read.error} />}
          <div className="page-actions">
            <ButtonLink
              variant="secondary"
              className="w-full"
              href="/app/notifications"
              onClick={close}
            >
              {t("notifications.all")}
            </ButtonLink>
          </div>
        </div>
      )}
    </Popover>
  );
}
