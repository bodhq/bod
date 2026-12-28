import { Bell, ClipboardCheck, LogOut } from "lucide-react";

import { useAccountNavigation } from "../../account/layout/AccountNavigation";
import { accountPaths } from "../../account/navigation";
import { ThemeChoice } from "../../appearance/components/ThemeChoice";
import { LogoutButton } from "../../auth/components/LogoutButton";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useRoleLabel } from "../../auth/roles";
import { accountDisplayName, useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { NotificationBell } from "../../notifications/components/NotificationBell";
import { Link } from "../../routing";
import { Avatar } from "../../ui/feedback/Avatar";
import { ProfilePreview } from "../../ui/feedback/ProfilePreview";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { ForwardIndicator } from "../../ui/navigation/ForwardIndicator";
import { NavList } from "../../ui/navigation/NavList";
import { DetailBar } from "../../ui/overlays/DetailPopover";
import { Popover } from "../../ui/overlays/Popover";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { AccountPlaceholder, SidebarNotificationPlaceholder } from "./ShellFrame";

function useAccount() {
  const { t } = useTranslation();
  const user = useAuthUser();
  const can = usePermissions();
  return {
    user,
    avatarUrl: can("profile.self.read") ? user?.avatar_url : undefined,
    name: accountDisplayName(user) || t("nav.account"),
    href: user?.must_change_password ? accountPaths.security : accountPaths.profile,
  };
}

// pro oznameni aplikace, pro vysledek ulozeni pouzij SaveStatus.
export function ShellNotifications() {
  const user = useAuthUser();
  if (!user) return <SidebarNotificationPlaceholder />;
  if (user.must_change_password) return null;
  return <NotificationBell className="sidebar-notifications" />;
}

export function MobileAccount() {
  const { t } = useTranslation();
  const { user, avatarUrl, name } = useAccount();
  if (!user) return <Skeleton variant="avatar" />;
  return (
    <Popover
      lazy
      size="detail"
      className="account-popup"
      align="end"
      label={t("nav.account")}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="nav-link mobile-shell-account"
          aria-label={t("nav.account")}
        >
          <Avatar src={avatarUrl} name={name} />
        </button>
      )}
    >
      {(close) => <AccountMenu close={close} />}
    </Popover>
  );
}

function AccountMenu({ close }: { close: () => void }) {
  const { t } = useTranslation();
  const items = useAccountNavigation();
  const { user, avatarUrl, name, href } = useAccount();
  const roleLabel = useRoleLabel();
  const can = usePermissions();
  if (!user) return null;
  const quick = !user.must_change_password && can("profile.self.read");
  return (
    <>
      <DetailBar title={t("nav.account")} close={close} />
      <div className="ui-detail-body">
        <Link className="nav-link account-identity" href={href} onClick={close}>
          <ProfilePreview
            name={name}
            detail={roleLabel(user.active_role)}
            username={user.username}
            avatarUrl={avatarUrl}
          />
          <ForwardIndicator />
        </Link>
        {!user.must_change_password && (
          <div className="account-menu-theme">
            <span>{t("appearance.theme")}</span>
            <ThemeChoice compact />
          </div>
        )}
        {quick && (
          <div className="account-shortcuts">
            <Link
              className="nav-link"
              onClick={close}
              href={`${accountPaths.notifications}?tab=work`}
            >
              <ClipboardCheck aria-hidden="true" size={18} />
              {t("notifications.work")}
            </Link>
            <Link className="nav-link" onClick={close} href={accountPaths.notifications}>
              <Bell aria-hidden="true" size={18} />
              {t("notifications.title")}
            </Link>
          </div>
        )}
        {!user.must_change_password && (
          <NavList
            ariaLabel={t("nav.settings")}
            onNavigate={close}
            items={items.filter((item) => item.href !== accountPaths.profile)}
          />
        )}
        <LogoutButton variant="secondary">
          <LogOut size={18} aria-hidden="true" />
          {t("auth.signOut")}
        </LogoutButton>
      </div>
    </>
  );
}

export function SidebarAccount({
  pending,
  onNavigate,
}: {
  pending: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const { user, avatarUrl, name, href } = useAccount();
  const roleLabel = useRoleLabel();
  if (!user) return <AccountPlaceholder />;
  const detail = pending ? undefined : roleLabel(user.active_role);
  const label = detail ? t("nav.profileLabel", { name, role: detail }) : name;
  const profile = { name, detail, avatarUrl };
  if (onNavigate)
    return (
      <>
        <Link
          href={href}
          className="nav-link sidebar-account"
          aria-description={t("nav.profile")}
          onClick={onNavigate}
        >
          <ProfilePreview {...profile} />
          <ForwardIndicator />
        </Link>
        <LogoutButton
          variant="secondary"
          size="icon"
          title={t("auth.signOut")}
          aria-label={t("auth.signOut")}
        >
          <LogOut size={18} aria-hidden="true" />
        </LogoutButton>
      </>
    );
  return (
    <Popover
      label={t("nav.account")}
      size="detail"
      className="account-popup"
      lazy
      trigger={(props) => (
        <Tooltip label={label} side="right" disabled={props["aria-expanded"]}>
          <button
            tabIndex={0}
            {...props}
            type="button"
            className="nav-link sidebar-account"
            aria-description={t("nav.profile")}
          >
            <ProfilePreview {...profile} />
          </button>
        </Tooltip>
      )}
    >
      {(close) => <AccountMenu close={close} />}
    </Popover>
  );
}
