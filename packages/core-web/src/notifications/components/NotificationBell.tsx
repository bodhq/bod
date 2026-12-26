import { Bell, BellDot, CheckCheck, Settings } from "lucide-react";

import { accountPaths } from "../../account/navigation";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useAuthStore } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SelectionButton } from "../../ui/forms/SelectionButton";
import { Stack } from "../../ui/layout/Flow";
import { PanelHeader } from "../../ui/layout/Panel";
import { SelectionList } from "../../ui/layout/SelectionList";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { Popover } from "../../ui/overlays/Popover";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { useInbox } from "../hooks/useInbox";
import { NotificationMeta } from "./NotificationMeta";

export function NotificationBell({ className }: { className?: string }) {
  const can = usePermissions();
  const session = useAuthStore((state) => state.sessionVersion);
  if (!can("profile.self.read")) return null;
  return <InboxBell key={session} className={className} />;
}

function InboxBell({ className }: { className?: string }) {
  const { t } = useTranslation();
  const router = useRouter();

  const { inbox, read, count, summary, canMarkAll, markAll, markRead, href, title } = useInbox({
    enabled: true,
    preview: true,
  });
  const label = count ? `${t("notifications.title")}, ${summary}` : t("notifications.title");
  return (
    <Popover
      lazy
      label={t("notifications.title")}
      trigger={(props) => (
        <Tooltip label={label} side="right" disabled={props["aria-expanded"]}>
          <NavigationButton
            {...props}
            className={className}
            aria-label={label}
            data-unread={count > 0 || undefined}
          >
            {count ? <BellDot size={18} /> : <Bell size={18} />}
          </NavigationButton>
        </Tooltip>
      )}
    >
      {(close) => (
        <Stack>
          <PanelHeader
            actionLayout="inline"
            title={t("notifications.title")}
            description={inbox.data?.items.length ? summary : undefined}
            actions={
              <>
                {count > 0 && (
                  <NavigationButton
                    title={t("notifications.markAllRead")}
                    aria-label={t("notifications.markAllRead")}
                    disabled={!canMarkAll}
                    onClick={markAll}
                  >
                    <CheckCheck size={18} />
                  </NavigationButton>
                )}
                <NavigationButton
                  title={t("notifications.preferences")}
                  aria-label={t("notifications.preferences")}
                  onClick={() => {
                    close();
                    router.push(`${accountPaths.notifications}?tab=preferences`);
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
            <SelectionList>
              {inbox.data.items.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <SelectionButton
                    selected={false}
                    onClick={() => {
                      markRead(item);
                      close();
                      router.push(href(item) ?? accountPaths.notifications);
                    }}
                  >
                    <span className="ui-stack" data-spacing="label">
                      <strong>{title(item)}</strong>
                      <NotificationMeta item={item} />
                    </span>
                  </SelectionButton>
                </li>
              ))}
            </SelectionList>
          )}
          {read.isError && <ErrorState error={read.error} />}
          <div className="page-actions">
            <NavigationLink className="w-full" href={accountPaths.notifications} onClick={close}>
              {t("notifications.all")}
            </NavigationLink>
          </div>
        </Stack>
      )}
    </Popover>
  );
}
