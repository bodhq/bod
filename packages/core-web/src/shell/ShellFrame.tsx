import type { ReactNode } from "react";

import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { cs } from "../i18n/messages";
import { Logo } from "../ui/brand/Logo";
import { Skeleton } from "../ui/feedback/Skeleton";
import { WorkspaceLoading } from "../ui/layout/WorkspaceLoading";
import { NavigationButton } from "../ui/navigation/NavigationButton";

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

export function AccountPlaceholder() {
  return (
    <span className="sidebar-account-content" aria-hidden="true">
      <Skeleton className="sidebar-avatar" />
      <span className="sidebar-identity">
        <Skeleton />
        <Skeleton variant="badge" />
      </span>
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
            <span className="sidebar-home">
              <Logo className="sidebar-mark" />
            </span>
            <NavigationButton aria-label={cs["nav.collapseSidebar"]}>
              <PanelLeftClose size={18} className="shell-placeholder-close" />
              <PanelLeftOpen size={18} className="shell-placeholder-open" />
            </NavigationButton>
          </div>
          <SidebarNavigationPlaceholder />
          <div className="sidebar-bottom">
            <div className="sidebar-user">
              <span className="nav-link sidebar-account">
                <AccountPlaceholder />
              </span>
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
          <Skeleton className="sidebar-avatar" />
        </div>
      }
    >
      <WorkspaceLoading />
    </ShellFrame>
  );
}
