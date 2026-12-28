import type { ReactNode } from "react";

import { useRef } from "react";

import { observeScrollEdges } from "../navigation/scroll-edges";
import { usePaneNavigation } from "./hooks/usePaneNavigation";
import { useWorkspaceHeight } from "./hooks/useWorkspaceHeight";
import { Page } from "./Page";
import { PanelContent, PanelHeader, PaneScroll } from "./Panel";

// pro seznam s detailem, na mobilu zachovej navrat k vyberu. pro nezavisle oddily pouzij
// Section.
export function MasterDetail({
  navigation,
  children,
  active,
  detailKey,
  fill = false,
  variant = "default",
}: {
  navigation: ReactNode;
  children: ReactNode;
  active: boolean;
  detailKey?: string;
  fill?: boolean;
  variant?: "default" | "workspace";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const rememberTrigger = usePaneNavigation(ref, active, detailKey);
  useWorkspaceHeight(ref, fill);
  const workspace = (
    <div ref={ref} className="ui-master-detail" data-active={active} data-fill={fill}>
      <div
        className="ui-master-detail-navigation ui-context-pane"
        data-docked={variant === "workspace" ? "start" : undefined}
        data-sticky={!fill || undefined}
        onClickCapture={rememberTrigger}
      >
        {fill || variant === "workspace" ? navigation : <PaneScroll>{navigation}</PaneScroll>}
      </div>
      <div className="ui-master-detail-content">{children}</div>
    </div>
  );
  return (
    <div className="ui-master-detail-shell" data-variant={variant}>
      {workspace}
    </div>
  );
}

// pro hlavicku souvisle pracovni plochy, v panelu pouzij PanelHeader.
export function WorkspaceHeader({
  title,
  actions,
  leading,
}: {
  title: ReactNode;
  actions?: ReactNode;
  leading?: ReactNode;
}) {
  return (
    <div className="ui-workspace-header">
      {leading}
      <PanelContent>
        <PanelHeader
          title={title}
          actions={actions}
          actionLayout={typeof title === "string" ? "inline" : "fixed"}
        />
      </PanelContent>
    </div>
  );
}

// pro obsah pracovni plochy s vlastnim posunem, nevkladej do nej dalsi stranku.
export function WorkspaceDocument({ children }: { children: ReactNode }) {
  return (
    <div ref={observeScrollEdges} className="ui-workspace-document">
      <Page>{children}</Page>
    </div>
  );
}
