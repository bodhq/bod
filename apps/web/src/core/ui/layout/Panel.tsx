import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { createContext, useContext } from "react";

import { cn } from "@/core/utils";

const PanelContext = createContext(false);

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
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  level?: "h2" | "h3";
}) {
  const insidePanel = useContext(PanelContext);
  const header = (
    <header className="panel-header">
      <div className="min-w-0">
        {eyebrow && <p className="ui-eyebrow">{eyebrow}</p>}
        <Heading>{title}</Heading>
        {description && <p className="panel-description">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
  return insidePanel ? header : <Panel className="panel-header-card">{header}</Panel>;
}
