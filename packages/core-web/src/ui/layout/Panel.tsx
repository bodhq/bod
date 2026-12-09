import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { createContext, useContext } from "react";

import { cn } from "../../utils";

const PanelContext = createContext(false);

export function usePanelContext() {
  return useContext(PanelContext);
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
  const insidePanel = usePanelContext();
  return insidePanel ? (
    <div className="ui-panel-toolbar" data-compact={compact || undefined}>
      {children}
    </div>
  ) : (
    <Panel as="div" className="ui-panel-toolbar" data-compact={compact || undefined}>
      {children}
    </Panel>
  );
}

export function Panel({
  as: Element = "section",
  padded = true,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"section"> & {
  as?: "section" | "article" | "aside" | "div" | "li" | "ul" | "ol" | "form" | "details";
  padded?: boolean;
}) {
  return (
    <PanelContext.Provider value={true}>
      <Element {...props} data-padded={padded} className={cn("ui-panel", className)}>
        {children}
      </Element>
    </PanelContext.Provider>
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
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  level?: "h1" | "h2" | "h3";
  icon?: ReactNode;
  context?: ReactNode;
}) {
  const insidePanel = useContext(PanelContext);
  const header = (
    <header className="panel-header">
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
  return insidePanel ? header : <Panel className="panel-header-card">{header}</Panel>;
}
