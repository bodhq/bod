import { ChevronRight, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { memo, useId } from "react";

import { useAccountNavigation } from "../../account/layout/AccountNavigation";
import { ThemeChoice } from "../../appearance/components/ThemeChoice";
import { useAppearanceStore } from "../../appearance/preferences";
import { LogoutButton } from "../../auth/components/LogoutButton";
import { useRoleLabel } from "../../auth/roles";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { NotificationBell } from "../../notifications/components/NotificationBell";
import { Link } from "../../routing";
import { Logo } from "../../ui/brand/Logo";
import { ProfileCard, ProfilePreview } from "../../ui/feedback/ProfilePreview";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { NavList } from "../../ui/navigation/NavList";
import { Popover } from "../../ui/overlays/Popover";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { HOME_NAVIGATION, type NavigationItem, navigationTitle } from "../navigation";
import { CommandTrigger } from "./ShellCommands";
import {
  AccountPlaceholder,
  SidebarNavigationPlaceholder,
  SidebarNotificationPlaceholder,
} from "./ShellFrame";

export const AppSidebar = memo(function AppSidebar({
  navigationPending = false,
  accountPending = false,
  mobile = false,
  compact = false,
  hiddenOnPhone = false,
  onExpand,
  onNavigate,
  navigation = HOME_NAVIGATION,
}: {
  navigationPending?: boolean;
  accountPending?: boolean;
  mobile?: boolean;
  compact?: boolean;
  hiddenOnPhone?: boolean;
  onExpand?: () => void;
  onNavigate?: () => void;
  navigation?: readonly NavigationItem[];
}) {
  const { t } = useTranslation();
  const sidebarId = useId();
  const roleLabel = useRoleLabel();
  const accountNavigation = useAccountNavigation();
  const user = useAuthUser();
  const sidebarCollapsed = useAppearanceStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = useAppearanceStore((state) => state.setSidebarCollapsed);
  const collapsed = (sidebarCollapsed || compact) && !mobile;
  const toggleLabel = t(
    compact ? "nav.open" : collapsed ? "nav.expandSidebar" : "nav.collapseSidebar",
  );
  const items = user?.must_change_password
    ? []
    : navigation.map((item) => ({ ...item, title: navigationTitle(item) }));
  const home = items.filter((item) => item.href === "/app");
  const modules = items.filter((item) => item.href !== "/app");
  const displayName = user?.display_name || user?.first_name || user?.username || t("nav.account");
  const activeRole = navigationPending ? undefined : roleLabel(user?.active_role);
  const profileLabel = activeRole
    ? t("nav.profileLabel", { name: displayName, role: activeRole })
    : displayName;
  const identity = (
    <ProfilePreview
      name={displayName}
      detail={activeRole}
      avatarUrl={user?.avatar_url}
      avatarOnly={collapsed}
    />
  );
  return (
    <aside
      id={sidebarId}
      className={`app-sidebar${mobile ? " app-sidebar-mobile" : ""}`}
      data-collapsed={collapsed}
      aria-label={t("nav.sidebar")}
    >
      <div className="sidebar-brand">
        {!mobile && (
          <Tooltip label={toggleLabel} side="right">
            <NavigationButton
              className="sidebar-toggle"
              onClick={() => (compact ? onExpand?.() : setSidebarCollapsed(!collapsed))}
              aria-label={toggleLabel}
              aria-expanded={compact ? undefined : !collapsed}
              aria-controls={compact ? undefined : sidebarId}
              aria-haspopup={compact ? "dialog" : undefined}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </NavigationButton>
          </Tooltip>
        )}
        <Link
          href="/app"
          className="sidebar-home"
          aria-label={t("nav.home")}
          aria-hidden={collapsed || undefined}
          inert={collapsed || undefined}
          tabIndex={collapsed ? -1 : undefined}
          onClick={onNavigate}
        >
          <Logo className="sidebar-mark" />
        </Link>
        {mobile && (
          <NavigationButton onClick={onNavigate} aria-label={t("nav.close")}>
            <X size={17} />
          </NavigationButton>
        )}
      </div>
      {!mobile && !user?.must_change_password && <CommandTrigger compact={collapsed} />}
      {navigationPending ? (
        <SidebarNavigationPlaceholder />
      ) : (
        <>
          {home.length > 0 && (
            <NavList
              items={home}
              className="sidebar-overview"
              isMinimized={collapsed}
              ariaLabel={t("nav.overview")}
              onNavigate={onNavigate}
            />
          )}
          {modules.length > 0 && (
            <NavList
              items={modules}
              isMinimized={collapsed}
              ariaLabel={t("nav.main")}
              onNavigate={onNavigate}
            />
          )}
        </>
      )}
      <div className="sidebar-bottom">
        <div className="sidebar-user">
          {accountPending ? (
            <span className="nav-link sidebar-account" inert>
              <AccountPlaceholder avatarOnly={collapsed} />
            </span>
          ) : mobile ? (
            <>
              <Link
                href={
                  user?.must_change_password ? "/app/settings/security" : "/app/settings/profile"
                }
                className="nav-link sidebar-account"
                aria-label={profileLabel}
                onClick={onNavigate}
              >
                {identity}
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
              <LogoutButton variant="secondary">{t("auth.signOut")}</LogoutButton>
            </>
          ) : (
            <Popover
              label={t("nav.account")}
              lazy
              trigger={(props) => (
                <button
                  tabIndex={0}
                  {...props}
                  type="button"
                  className="nav-link sidebar-account"
                  aria-label={profileLabel}
                  title={profileLabel}
                >
                  {identity}
                </button>
              )}
            >
              {(close) => (
                <div className="ui-stack">
                  <ProfileCard
                    name={displayName}
                    username={user?.username}
                    avatarUrl={user?.avatar_url}
                    detail={activeRole}
                  />
                  <NavList
                    ariaLabel={t("nav.account")}
                    onNavigate={() => {
                      close();
                      onNavigate?.();
                    }}
                    items={accountNavigation}
                  />
                  <div className="account-menu-theme">
                    <p className="ui-eyebrow">{t("appearance.theme")}</p>
                    <ThemeChoice />
                  </div>
                  <LogoutButton variant="secondary">{t("auth.signOut")}</LogoutButton>
                </div>
              )}
            </Popover>
          )}
          {!mobile &&
            !hiddenOnPhone &&
            !user?.must_change_password &&
            (accountPending ? (
              <SidebarNotificationPlaceholder />
            ) : (
              <NotificationBell className="sidebar-notifications" />
            ))}
        </div>
      </div>
    </aside>
  );
});
