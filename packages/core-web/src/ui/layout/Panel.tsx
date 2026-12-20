import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { createContext, useContext } from "react";

import { cn } from "../../utils";
import { contextSurface } from "../overlays/context-menu";

const PanelContext = createContext(false);

export function usePanelContext() {
  return useContext(PanelContext);
}

export function PanelContent({ children }: { children: ReactNode }) {
  return <PanelContext.Provider value={true}>{children}</PanelContext.Provider>;
}

export function PanelBoundary({ children }: { children: ReactNode }) {
  const insidePanel = usePanelContext();
  return insidePanel ? children : <Panel as="div">{children}</Panel>;
}

export function PanelToolbar({
  children,
  compact = false,
}: {
  children: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className="ui-panel-toolbar" data-compact={compact || undefined}>
      {children}
    </div>
  );
}

export function Panel({
  as: Element = "section",
  surface = "default",
  padded = surface === "default" ? undefined : true,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"section"> & {
  as?: "section" | "article" | "aside" | "div" | "li" | "ul" | "ol" | "form" | "details";
  padded?: boolean;
  surface?: "default" | "plain" | "card";
}) {
  return (
    <PanelContent>
      <Element
        {...props}
        data-padded={padded}
        data-surface={surface}
        className={cn("ui-panel", className)}
      >
        {children}
      </Element>
    </PanelContent>
  );
}

export function PanelHeader({
  title,
  description,
  eyebrow,
  actions,
  level: Heading = "h2",
  icon,
  context,
  actionLayout = "wrap",
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  level?: "h1" | "h2" | "h3";
  icon?: ReactNode;
  context?: ReactNode;
  actionLayout?: "wrap" | "inline" | "fixed";
}) {
  return (
    <header
      {...(actions ? contextSurface : {})}
      className="panel-header"
      data-action-layout={actionLayout}
    >
      <div className="panel-header-copy">
        {eyebrow && <p className="ui-eyebrow">{eyebrow}</p>}
        {context && <div className="panel-header-context">{context}</div>}
        <Heading>
          {icon && (
            <span className="panel-heading-icon" aria-hidden="true">
              {icon}
            </span>
          )}
          {title}
        </Heading>
        {description && <p className="panel-description">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}
