import { ChevronRight, ChevronUp, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useId } from "react";

import { useAccountNavigation } from "../account/layout/AccountNavigation";
import { useAppearanceStore } from "../appearance/preferences";
import { ThemeChoice } from "../appearance/ThemeChoice";
import { LogoutButton } from "../auth/components/LogoutButton";
import { useRoleLabel } from "../auth/roles";
import { useAuthUser } from "../auth/store";
import { useTranslation } from "../i18n/runtime";
import { NotificationBell } from "../notifications/views/NotificationBell";
import { Link } from "../routing";
import { Logo } from "../ui/brand/Logo";
import { Avatar } from "../ui/feedback/Avatar";
import { ValueText } from "../ui/layout/ValueText";
import { NavigationButton } from "../ui/navigation/NavigationButton";
import { NavList } from "../ui/navigation/NavList";
import { Popover } from "../ui/overlays/Popover";
import { HOME_NAVIGATION, type NavigationItem, navigationTitle } from "./navigation";
import { AccountPlaceholder, SidebarNavigationPlaceholder } from "./ShellFrame";

export function AppSidebar({
  navigationPending = false,
  accountPending = false,
  mobile = false,
  compact = false,
  onExpand,
  onNavigate,
  navigation = HOME_NAVIGATION,
}: {
  navigationPending?: boolean;
  accountPending?: boolean;
  mobile?: boolean;
  compact?: boolean;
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
  const items = user?.must_change_password
    ? []
    : navigation.map((item) => ({ ...item, title: navigationTitle(item) }));
  const displayName = user?.display_name || user?.first_name || user?.username || t("nav.account");
  const activeRole = roleLabel(user?.active_role);
  const identity = (
    <span className="sidebar-account-content">
      <Avatar src={user?.avatar_url} name={displayName} className="sidebar-avatar" />
      <span className="sidebar-identity" aria-hidden={collapsed || undefined}>
        <strong className="sidebar-name">{displayName}</strong>
        <ValueText>{activeRole}</ValueText>
      </span>
      {mobile ? (
        <ChevronRight size={16} aria-hidden="true" />
      ) : (
        <ChevronUp size={16} className="sidebar-account-icon" aria-hidden="true" />
      )}
    </span>
  );
  return (
    <aside
      id={sidebarId}
      className={`app-sidebar${mobile ? " app-sidebar-mobile" : ""}`}
      data-collapsed={collapsed}
      aria-label={t("nav.sidebar")}
    >
      <div className="sidebar-brand">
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
        <div className="sidebar-brand-actions">
          {mobile ? (
            <NavigationButton onClick={onNavigate} aria-label={t("nav.close")}>
              <X size={17} />
            </NavigationButton>
          ) : (
            <NavigationButton
              onClick={() => (compact ? onExpand?.() : setSidebarCollapsed(!collapsed))}
              aria-label={t(
                compact ? "nav.open" : collapsed ? "nav.expandSidebar" : "nav.collapseSidebar",
              )}
              title={t(
                compact ? "nav.open" : collapsed ? "nav.expandSidebar" : "nav.collapseSidebar",
              )}
              aria-expanded={compact ? undefined : !collapsed}
              aria-controls={compact ? undefined : sidebarId}
              aria-haspopup={compact ? "dialog" : undefined}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </NavigationButton>
          )}
          {!mobile && !accountPending && <NotificationBell />}
        </div>
      </div>
      {navigationPending ? (
        <SidebarNavigationPlaceholder />
      ) : (
        <NavList
          items={items}
          isMinimized={collapsed}
          ariaLabel={t("nav.main")}
          onNavigate={onNavigate}
        />
      )}
      <div className="sidebar-bottom">
        <div className="sidebar-user">
          {accountPending ? (
            <span className="nav-link sidebar-account" inert>
              <AccountPlaceholder />
            </span>
          ) : mobile ? (
            <>
              <Link
                href="/app/settings/profile"
                className="nav-link sidebar-account"
                aria-label={t("nav.account")}
                onClick={onNavigate}
              >
                {identity}
              </Link>
              <LogoutButton variant="secondary">{t("auth.signOut")}</LogoutButton>
            </>
          ) : (
            <Popover
              label={t("nav.account")}
              trigger={(props) => (
                <button
                  tabIndex={0}
                  {...props}
                  type="button"
                  className="nav-link sidebar-account"
                  aria-label={t("nav.profileLabel", { name: displayName, role: activeRole })}
                  title={collapsed ? t("nav.account") : undefined}
                >
                  {identity}
                </button>
              )}
            >
              {(close) => (
                <div className="ui-stack">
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
        </div>
      </div>
    </aside>
  );
}
