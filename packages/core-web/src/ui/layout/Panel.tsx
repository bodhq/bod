import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { createContext, useContext } from "react";

import { cn } from "../../utils";
import { observeScrollEdges } from "../navigation/scroll-edges";
import { contextSurface } from "../overlays/context-menu";

const PanelContext = createContext(false);

export function usePanelContext() {
  return useContext(PanelContext);
}

// pro samostatny nadpis polozky. skupiny radku pouzivaji group, akce patri do PanelHeader.
export function ItemTitle({ children, group = false }: { children: ReactNode; group?: boolean }) {
  return <h3 className={group ? "ui-group-title" : "ui-item-title"}>{children}</h3>;
}

// pro obsah panelu pod zahlavim, pro akce pouzij PanelToolbar.
export function PanelContent({ children }: { children: ReactNode }) {
  return <PanelContext.Provider value={true}>{children}</PanelContext.Provider>;
}

// pro oddeleni kontextu panelu, viditelnou plochu vytvari Panel.
export function PanelBoundary({ children }: { children: ReactNode }) {
  const insidePanel = usePanelContext();
  return insidePanel ? children : <Panel as="div">{children}</Panel>;
}

// pro ovladace obsahu panelu, navigaci mezi strankami vloz do SubNavigation.
export function PanelToolbar({
  children,
  actions,
  compact = false,
  align = "center",
}: {
  children: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
  align?: "center" | "end";
}) {
  return (
    <div className="ui-panel-toolbar" data-align={align} data-compact={compact || undefined}>
      {children}
      {actions}
    </div>
  );
}

// maska patri jen na posouvany obsah, ramecek zustava na rodici.
export function PaneScroll({ children }: { children: ReactNode }) {
  return (
    <div ref={observeScrollEdges} className="ui-pane-scroll">
      {children}
    </div>
  );
}

// pro oddil bez ramu, surface="card" jen pro samostatny objekt. karty nevnoruj.
export function Panel({
  as: Element = "section",
  surface = "default",
  stack,
  scrollable,
  padded = surface === "default" ? undefined : true,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"section"> & {
  as?: "section" | "article" | "aside" | "div" | "li" | "ul" | "ol" | "form" | "details";
  stack?: boolean | "compact";
  scrollable?: boolean | "pane";
  padded?: boolean;
  surface?: "default" | "plain" | "card";
}) {
  return (
    <PanelContent>
      <Element
        {...props}
        ref={scrollable === true ? observeScrollEdges : undefined}
        data-padded={padded}
        data-surface={surface}
        {...(stack === "compact" ? { "data-compact": true } : {})}
        className={cn("ui-panel", stack && "ui-stack", className)}
      >
        {scrollable === "pane" ? <PaneScroll>{children}</PaneScroll> : children}
      </Element>
    </PanelContent>
  );
}

// pro nazev a akce jednoho oddilu, hlavni titulek patri do PageHeader.
export function PanelHeader({
  title,
  description,
  eyebrow,
  actions,
  level: Heading = "h2",
  variant = "section",
  icon,
  context,
  actionLayout = "wrap",
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  level?: "h1" | "h2" | "h3";
  variant?: "page" | "title" | "section" | "intro";
  icon?: ReactNode;
  context?: ReactNode;
  actionLayout?: "wrap" | "inline" | "fixed";
}) {
  return (
    <header
      {...(actions ? contextSurface : {})}
      className="panel-header"
      data-variant={variant}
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
