import { LogOut } from "lucide-react";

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
import { ProfileCard, ProfilePreview } from "../../ui/feedback/ProfilePreview";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { Stack } from "../../ui/layout/Flow";
import { ForwardIndicator } from "../../ui/navigation/ForwardIndicator";
import { NavList } from "../../ui/navigation/NavList";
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
  const { user, avatarUrl, name, href } = useAccount();
  return (
    <Link href={href} className="nav-link mobile-shell-account" aria-label={t("nav.account")}>
      {user ? <Avatar src={avatarUrl} name={name} /> : <Skeleton variant="avatar" />}
    </Link>
  );
}

function AccountMenu({ close }: { close: () => void }) {
  const { t } = useTranslation();
  const items = useAccountNavigation();
  return (
    <>
      <NavList ariaLabel={t("nav.account")} onNavigate={close} items={items} />
      <div className="account-menu-theme">
        <p className="ui-eyebrow">{t("appearance.theme")}</p>
        <ThemeChoice />
      </div>
      <LogoutButton variant="secondary" />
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
      lazy
      trigger={(props) => (
        <Tooltip label={label} side="right" disabled={props["aria-expanded"]}>
          <button
            tabIndex={0}
            {...props}
            type="button"
            className="nav-link sidebar-account"
            aria-label={label}
          >
            <ProfilePreview {...profile} />
          </button>
        </Tooltip>
      )}
    >
      {(close) => (
        <Stack>
          <ProfileCard {...profile} username={user.username} />
          <AccountMenu close={close} />
        </Stack>
      )}
    </Popover>
  );
}
