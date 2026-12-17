import type { ReactNode } from "react";

import { Menu, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";

import { cs } from "../../i18n";
import { Logo } from "../../ui/brand/Logo";
import { ProfilePreview } from "../../ui/feedback/ProfilePreview";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { WorkspaceLoading } from "../../ui/layout/WorkspaceLoading";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { contextFallback } from "../../ui/overlays/context-menu";

export function ShellFrame({
  sidebar,
  header,
  children,
  before,
  after,
  collapsed,
  placeholder = false,
}: {
  sidebar: ReactNode;
  header: ReactNode;
  children?: ReactNode;
  before?: ReactNode;
  after?: ReactNode;
  collapsed?: boolean;
  placeholder?: boolean;
}) {
  return (
    <div
      {...(!placeholder && contextFallback)}
      className={`app-shell${placeholder ? " shell-placeholder" : ""}`}
      data-sidebar-collapsed={collapsed}
      aria-hidden={placeholder || undefined}
      inert={placeholder || undefined}
    >
      {before}
      {sidebar}
      <div className="app-shell-content">
        {header}
        <main id="main-content" tabIndex={-1} className="app-main">
          {children}
        </main>
      </div>
      {after}
    </div>
  );
}

export function SidebarNavigationPlaceholder() {
  return (
    <div className="nav-list sidebar-placeholder" aria-hidden="true" inert>
      {["overview", "first", "second", "third", "fourth"].map((key) => (
        <span className="nav-link" key={key}>
          <Skeleton className="sidebar-placeholder-icon" />
          <span className="nav-label">
            <Skeleton />
          </span>
        </span>
      ))}
    </div>
  );
}

export function AccountPlaceholder({ avatarOnly = false }: { avatarOnly?: boolean }) {
  return <ProfilePreview pending avatarOnly={avatarOnly} />;
}

export function SidebarNotificationPlaceholder() {
  return (
    <span className="nav-link sidebar-notifications" aria-hidden="true" inert>
      <Skeleton className="sidebar-placeholder-icon" />
    </span>
  );
}

// stejny ram a styly pred spustenim Reactu i pri cekani na relaci
export function ShellPlaceholder() {
  return (
    <ShellFrame
      placeholder
      sidebar={
        <aside className="app-sidebar">
          <div className="sidebar-brand">
            <NavigationButton className="sidebar-toggle" aria-label={cs["nav.collapseSidebar"]}>
              <PanelLeftClose size={18} className="shell-placeholder-close" />
              <PanelLeftOpen size={18} className="shell-placeholder-open" />
            </NavigationButton>
            <span className="sidebar-home">
              <Logo className="sidebar-mark" />
            </span>
          </div>
          <span className="nav-link sidebar-search">
            <Search aria-hidden="true" />
            <span className="nav-label">{cs["palette.open"]}</span>
          </span>
          <SidebarNavigationPlaceholder />
          <div className="sidebar-bottom">
            <div className="sidebar-user">
              <span className="nav-link sidebar-account">
                <AccountPlaceholder />
              </span>
              <SidebarNotificationPlaceholder />
            </div>
          </div>
        </aside>
      }
      header={
        <div className="mobile-shell-header">
          <NavigationButton aria-label={cs["nav.open"]}>
            <Menu size={20} />
          </NavigationButton>
          <p className="mobile-shell-title">
            <Skeleton variant="title" />
          </p>
          <NavigationButton aria-label={cs["palette.title"]}>
            <Search aria-hidden="true" />
          </NavigationButton>
          <SidebarNotificationPlaceholder />
          <span className="nav-link mobile-shell-account">
            <Skeleton variant="avatar" />
          </span>
        </div>
      }
    >
      <WorkspaceLoading />
    </ShellFrame>
  );
}
