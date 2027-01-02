import type { ShellNavigation } from "../navigation";

import { PanelLeftClose, X } from "lucide-react";
import { memo, useId } from "react";

import { authPaths } from "../../auth/routes";
import { useTranslation } from "../../i18n/runtime";
import { Link } from "../../routing";
import { Logo } from "../../ui/brand/Logo";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { NavList } from "../../ui/navigation/NavList";
import { observeScrollEdges } from "../../ui/navigation/scroll-edges";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { ShellNotifications, SidebarAccount } from "./ShellAccount";
import { CommandTrigger } from "./ShellCommands";
import { SidebarFooter, SidebarNavigationPlaceholder } from "./ShellFrame";

type SidebarProps = {
  navigation: ShellNavigation;
  pending: boolean;
  mode: "expanded" | "collapsed" | "tablet" | "drawer";
  onToggle: () => void;
};

export const AppSidebar = memo(function AppSidebar({
  navigation,
  pending,
  mode,
  onToggle,
}: SidebarProps) {
  const { t } = useTranslation();
  const sidebarId = useId();
  const mobile = mode === "drawer";
  const compact = mode === "tablet";
  const collapsed = compact || mode === "collapsed";
  const onNavigate = mobile ? onToggle : undefined;
  const toggleLabel = t(
    compact ? "nav.open" : collapsed ? "nav.expandSidebar" : "nav.collapseSidebar",
  );
  return (
    <aside
      ref={observeScrollEdges}
      id={sidebarId}
      className={`app-sidebar${mobile ? " app-sidebar-mobile" : ""}`}
      data-collapsed={collapsed}
      aria-label={t("nav.sidebar")}
    >
      <div className="sidebar-brand">
        <Link
          href={authPaths.home}
          className="sidebar-home"
          aria-label={t("nav.home")}
          aria-hidden={collapsed || undefined}
          inert={collapsed || undefined}
          tabIndex={collapsed ? -1 : undefined}
          onClick={onNavigate}
        >
          <Logo className="sidebar-mark" aria-hidden="true" />
        </Link>
        {!mobile && (
          <Tooltip label={toggleLabel} side="right">
            <NavigationButton
              className="sidebar-toggle"
              onClick={onToggle}
              aria-label={toggleLabel}
              aria-expanded={compact ? undefined : !collapsed}
              aria-controls={compact ? undefined : sidebarId}
              aria-haspopup={compact ? "dialog" : undefined}
            >
              <PanelLeftClose size={18} aria-hidden="true" />
            </NavigationButton>
          </Tooltip>
        )}
        {mobile && (
          <NavigationButton onClick={onNavigate} aria-label={t("nav.close")}>
            <X size={17} />
          </NavigationButton>
        )}
      </div>
      {!mobile && !navigation.restricted && <CommandTrigger compact={collapsed} />}
      {pending ? (
        <SidebarNavigationPlaceholder />
      ) : (
        <>
          {navigation.home.length > 0 && (
            <NavList
              items={navigation.home}
              className="sidebar-overview"
              isMinimized={collapsed}
              ariaLabel={t("nav.overview")}
              onNavigate={onNavigate}
            />
          )}
          {navigation.modules.length > 0 && (
            <NavList
              items={navigation.modules}
              isMinimized={collapsed}
              ariaLabel={t("nav.main")}
              onNavigate={onNavigate}
            />
          )}
        </>
      )}
      <SidebarFooter>
        {!mobile && <ShellNotifications />}
        <SidebarAccount pending={pending} onNavigate={onNavigate} />
      </SidebarFooter>
    </aside>
  );
});
