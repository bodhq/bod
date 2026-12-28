import type { ReactNode, Ref } from "react";

import { Menu, PanelLeftClose, Search } from "lucide-react";

import { cs } from "../../i18n";
import { Logo } from "../../ui/brand/Logo";
import { ProfilePreview } from "../../ui/feedback/ProfilePreview";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { SearchTrigger } from "../../ui/forms/SearchControl";
import { TaskOutlet } from "../../ui/layout/TaskPage";
import { WorkspaceLoading } from "../../ui/layout/WorkspaceLoading";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { observeScrollEdges } from "../../ui/navigation/scroll-edges";
import { contextFallback } from "../../ui/overlays/context-menu";
import { Tooltip } from "../../ui/overlays/Tooltip";

// pro vnejsi ram aplikace, v agende pouzij ModuleLayout.
export function ShellFrame({
  ref,
  sidebar,
  header,
  children,
  before,
  after,
  collapsed,
  placeholder = false,
}: {
  ref?: Ref<HTMLDivElement>;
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
      ref={ref}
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
        <main
          ref={placeholder ? undefined : observeScrollEdges}
          id="main-content"
          tabIndex={placeholder ? -1 : 0}
          className="app-main"
        >
          {placeholder ? children : <TaskOutlet>{children}</TaskOutlet>}
        </main>
      </div>
      {after}
    </div>
  );
}

// pri prvnim nacteni navigace, pri obnove zachovej odkazy.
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

// na uzke obrazovce pro pristup k nabidce, odkazy agendy ponech v jejim zahlavi.
export function MobileBar({
  navigationRef,
  menu,
  title,
  pending = true,
  children,
}: {
  navigationRef?: Ref<HTMLDivElement>;
  menu: ReactNode;
  title?: string;
  pending?: boolean;
  children: ReactNode;
}) {
  return (
    <header className="mobile-shell-header">
      {menu}
      <div className="mobile-shell-navigation" ref={navigationRef} />
      <Tooltip label={title}>
        <p className="mobile-shell-title">
          {pending ? <Skeleton variant="title" /> : (title ?? <Logo className="sidebar-mark" />)}
        </p>
      </Tooltip>
      {children}
    </header>
  );
}

// pro spodni cast navigace, akce agendy ponech u obsahu.
export function SidebarFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sidebar-bottom">
      <div className="sidebar-user">{children}</div>
    </div>
  );
}

// pri cekani na ucet, pro odhlaseny stav pouzij prihlaseni.
export function AccountPlaceholder() {
  return (
    <span className="nav-link sidebar-account" inert>
      <ProfilePreview pending />
    </span>
  );
}

// pri nacitani oznameni, prazdny seznam zobraz samostatne.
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
            <span className="sidebar-home">
              <Logo className="sidebar-mark" />
            </span>
            <NavigationButton className="sidebar-toggle" aria-label={cs["nav.collapseSidebar"]}>
              <PanelLeftClose size={18} aria-hidden="true" />
            </NavigationButton>
          </div>
          <SearchTrigger className="sidebar-search" tabIndex={-1} aria-label={cs["palette.open"]}>
            <span className="nav-label">
              <Skeleton variant="value" />
            </span>
          </SearchTrigger>
          <SidebarNavigationPlaceholder />
          <SidebarFooter>
            <AccountPlaceholder />
            <SidebarNotificationPlaceholder />
          </SidebarFooter>
        </aside>
      }
      header={
        <MobileBar
          menu={
            <NavigationButton aria-label={cs["nav.open"]}>
              <Menu size={20} />
            </NavigationButton>
          }
        >
          <NavigationButton aria-label={cs["palette.title"]}>
            <Search aria-hidden="true" />
          </NavigationButton>
          <SidebarNotificationPlaceholder />
          <span className="nav-link mobile-shell-account">
            <Skeleton variant="avatar" />
          </span>
        </MobileBar>
      }
    >
      <WorkspaceLoading />
    </ShellFrame>
  );
}
