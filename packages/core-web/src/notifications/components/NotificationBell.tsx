import { Bell, Settings } from "lucide-react";

import { accountPaths } from "../../account/navigation";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useAuthStore } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { CountIndicator } from "../../ui/feedback/CountIndicator";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { DetailBar } from "../../ui/overlays/DetailPopover";
import { Popover } from "../../ui/overlays/Popover";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { useInbox } from "../hooks/useInbox";
import { MarkInboxRead, NotificationFeed } from "./NotificationFeed";

export function NotificationBell({ className }: { className?: string }) {
  const can = usePermissions();
  const session = useAuthStore((state) => state.sessionVersion);
  if (!can("profile.self.read")) return null;
  return <InboxBell key={session} className={className} />;
}

function InboxBell({ className }: { className?: string }) {
  const { t } = useTranslation();

  const model = useInbox({
    enabled: true,
    preview: true,
  });
  const { count, summary } = model;
  const badgeText = count > 99 ? "99+" : String(count);
  const label = count
    ? `${t("notifications.title")} ${badgeText} (${summary})`
    : t("notifications.title");
  return (
    <Popover
      size="detail"
      lazy
      label={t("notifications.title")}
      trigger={(props) => (
        <Tooltip label={label} side="right" disabled={props["aria-expanded"]}>
          <NavigationButton {...props} className={className} aria-label={label}>
            <span className="inbox-bell" aria-hidden="true">
              <Bell size={18} />
              <CountIndicator overlay compact count={count} />
            </span>
            <span className="sidebar-bell-label" aria-hidden="true">
              <span>{t("notifications.title")}</span>
              <CountIndicator compact count={count} />
            </span>
          </NavigationButton>
        </Tooltip>
      )}
    >
      {(close) => (
        <>
          <DetailBar
            title={
              <span className="inbox-heading">
                {t("notifications.title")}
                <CountIndicator compact count={count} />
              </span>
            }
            close={close}
          >
            <MarkInboxRead model={model} />
            <NavigationLink
              href={`${accountPaths.notifications}?tab=preferences`}
              aria-label={t("notifications.preferences")}
              title={t("notifications.preferences")}
              onClick={close}
            >
              <Settings size={18} aria-hidden="true" />
            </NavigationLink>
          </DetailBar>
          <div className="ui-detail-body">
            <NotificationFeed model={model} close={close} empty={t("notifications.empty")} />
            <NavigationLink className="w-full" href={accountPaths.notifications} onClick={close}>
              {t("notifications.all")}
            </NavigationLink>
          </div>
        </>
      )}
    </Popover>
  );
}
