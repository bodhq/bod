import { LogOut, Settings, X } from "lucide-react";

import { useAppearanceStore } from "../appearance/preferences";
import { LogoutButton } from "../auth/components/LogoutButton";
import { useRoleLabel } from "../auth/roles";
import { useAuthUser } from "../auth/store";
import { useTranslation } from "../i18n/runtime";
import { Link } from "../routing/index";
import { Button } from "../ui/actions/Button";
import { Logo } from "../ui/brand/Logo";
import { NavList } from "../ui/navigation/NavList";
import { HOME_NAVIGATION, type NavigationItem, navigationTitle } from "./navigation";

export function AppSidebar({
  mobile = false,
  onNavigate,
  navigation = HOME_NAVIGATION,
}: {
  mobile?: boolean;
  onNavigate?: () => void;
  navigation?: readonly NavigationItem[];
}) {
  const { t, i18n } = useTranslation();
  const roleLabel = useRoleLabel();
  const user = useAuthUser();
  const sidebarCollapsed = useAppearanceStore((state) => state.sidebarCollapsed);
  const collapsed = sidebarCollapsed && !mobile;
  const items = user?.must_change_password
    ? []
    : navigation.map((item) => ({ ...item, title: navigationTitle(item) }));
  const displayName = user?.display_name || user?.first_name || user?.username || t("nav.account");
  const activeRole = roleLabel(user?.active_role);
  return (
    <aside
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
        {mobile && (
          <Button variant="ghost" size="icon" onClick={onNavigate} aria-label={t("nav.close")}>
            <X size={17} />
          </Button>
        )}
      </div>
      <NavList
        items={items}
        isMinimized={collapsed}
        ariaLabel={t("nav.main")}
        onNavigate={onNavigate}
      />
      <div className="sidebar-bottom">
        <NavList
          items={[{ title: t("nav.account"), href: "/app/settings", icon: Settings }]}
          isMinimized={collapsed}
          ariaLabel={t("nav.account")}
          onNavigate={onNavigate}
        />
        <div className="sidebar-user">
          <Link
            href="/app/settings/profile"
            aria-label={
              collapsed ? t("nav.profileLabel", { name: displayName, role: activeRole }) : undefined
            }
            onClick={onNavigate}
            className="sidebar-profile"
          >
            {!collapsed && <span className="sr-only">{t("nav.profilePrefix")}</span>}
            <span className="sidebar-avatar" aria-hidden="true">
              {displayName.slice(0, 1).toLocaleUpperCase(i18n.resolvedLanguage)}
            </span>
            <span className="sidebar-identity" aria-hidden={collapsed || undefined}>
              <strong className="sidebar-name">{displayName}</strong>
              <span className="sidebar-role">{activeRole}</span>
            </span>
          </Link>
          <LogoutButton
            className="sidebar-logout"
            variant="ghost"
            aria-label={t("auth.signOut")}
            title={collapsed ? t("auth.signOut") : undefined}
          >
            <LogOut size={17} aria-hidden="true" />
            <span className="sidebar-logout-label" aria-hidden={collapsed || undefined}>
              {t("auth.signOut")}
            </span>
          </LogoutButton>
        </div>
      </div>
    </aside>
  );
}
