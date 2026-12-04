"use client";

import type { ReactNode } from "react";

import { createContext, Fragment, useCallback, useContext, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { Panel } from "@/core/ui/layout/Panel";
import { PageBreadcrumbs, PageHeaderActions } from "@/core/ui/navigation/PageBreadcrumbs";
import { cn } from "@/core/utils";

const ModuleNavigationContext = createContext<(id: string, navigation: ReactNode | null) => void>(
  () => {},
);
const ModuleToolbarContext = createContext<HTMLElement | null>(null);

export function ModuleToolbar({ children }: { children: ReactNode }) {
  const host = useContext(ModuleToolbarContext);
  return host ? createPortal(children, host) : null;
}

export function useModuleNavigation() {
  return useContext(ModuleNavigationContext);
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("app-page", className)}>{children}</div>;
}

export function ModuleLayout({
  title,
  actions,
  navigation,
  children,
  className,
}: {
  title: string;
  actions?: ReactNode;
  navigation?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const [registeredNavigation, setRegisteredNavigation] = useState<Record<string, ReactNode>>({});
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null);
  const registerNavigation = useCallback((id: string, value: ReactNode | null) => {
    setRegisteredNavigation((current) => {
      if (value === null) {
        if (!(id in current)) return current;
        const next = { ...current };
        delete next[id];
        return next;
      }
      return current[id] === value ? current : { ...current, [id]: value };
    });
  }, []);
  const navigations = useMemo(
    () => [
      ...(navigation ? [{ id: "provided", content: navigation }] : []),
      ...Object.entries(registeredNavigation).map(([id, content]) => ({
        id: `registered:${id}`,
        content,
      })),
    ],
    [navigation, registeredNavigation],
  );
  return (
    <div className="module-layout">
      <header className="module-topbar" data-has-navigation={navigations.length > 0}>
        <div className="module-topbar-navigation">
          {navigations.map(({ id, content }) => (
            <Fragment key={id}>{content}</Fragment>
          ))}
          <div className="module-toolbar-host" ref={setToolbarHost} />
        </div>
        <div className="module-topbar-actions">
          {actions}
          <PageHeaderActions />
        </div>
      </header>
      <Page className={cn("module-layout-content", className)}>
        <h1 className="sr-only">{title}</h1>
        <ModuleNavigationContext.Provider value={registerNavigation}>
          <ModuleToolbarContext.Provider value={toolbarHost}>
            {children}
          </ModuleToolbarContext.Provider>
        </ModuleNavigationContext.Provider>
      </Page>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  compact = true,
  showBreadcrumbs = true,
  showAppActions = true,
  fullWidth = false,
  level = "h1",
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  compact?: boolean;
  showBreadcrumbs?: boolean;
  showAppActions?: boolean;
  fullWidth?: boolean;
  level?: "h1" | "h2";
}) {
  const Heading = level;
  return (
    <header
      className={cn(
        "page-header",
        compact && "page-header-compact",
        fullWidth && "page-header-fullwidth",
      )}
    >
      <div className="page-header-copy">
        {showBreadcrumbs && <PageBreadcrumbs currentTitle={title} />}
        <Heading className="page-title">{title}</Heading>
        {description && <p>{description}</p>}
      </div>
      {(actions || showAppActions) && (
        <div className="page-actions">
          {actions}
          {showAppActions && <PageHeaderActions />}
        </div>
      )}
    </header>
  );
}

export function Section({
  title,
  description,
  icon,
  actions,
  children,
  className,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Panel as="section" className={cn("ui-section", className)}>
      <header className="section-header">
        <h2>
          {icon && <span aria-hidden="true">{icon}</span>}
          {title}
        </h2>
        {description && <p>{description}</p>}
      </header>
      <div className="section-content">
        {actions && <div className="section-actions">{actions}</div>}
        {children}
      </div>
    </Panel>
  );
}
