import type { ReactNode } from "react";

import { useLayoutEffect, useRef } from "react";

import { playMotion } from "../motion";
import { Page } from "./Page";
import { PanelContent, PanelHeader } from "./Panel";
import { observeViewport } from "./viewport";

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
  const previous = useRef({ active, detailKey });
  const trigger = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const changed = previous.current.active !== active;
    const newDetail = changed || previous.current.detailKey !== detailKey;
    previous.current = { active, detailKey };
    const panes = ref.current?.children;
    const next = panes?.[active ? 1 : 0];
    const other = panes?.[active ? 0 : 1];
    if (!(next instanceof HTMLElement)) return;
    if (other?.getClientRects().length) {
      // u dlouheho seznamu muze zacinat novy detail nad viditelnou oblasti
      if (active && detailKey) {
        const header = next.closest(".module-layout")?.querySelector(".module-topbar");
        if (next.getBoundingClientRect().top < (header?.getBoundingClientRect().bottom ?? 0))
          next.scrollIntoView({ block: "start", behavior: "instant" });
      }
      if (!active || !newDetail) return;
      const motion = playMotion(
        next,
        [
          { translate: "0.75rem 0", opacity: 0.75 },
          { translate: "none", opacity: 1 },
        ],
        "surface",
      );
      return () => motion?.cancel();
    }
    if (!changed) return;
    const fallback = next.querySelector<HTMLElement>("[data-pane-focus]");
    const target =
      !active && trigger.current && next.contains(trigger.current) ? trigger.current : fallback;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
    const motion = playMotion(
      next,
      [
        { translate: active ? "12px" : "-12px", opacity: 0.84 },
        { translate: "0", opacity: 1 },
      ],
      "surface",
    );
    return () => motion?.cancel();
  }, [active, detailKey]);
  useLayoutEffect(() => {
    const element = ref.current;
    const container = element?.closest<HTMLElement>(".app-main");
    if (!fill || !element || !container) return;
    const measure = () => {
      const safeBottom = Number.parseFloat(getComputedStyle(container).paddingBottom) || 0;
      const bottom = Math.min(
        container.getBoundingClientRect().bottom - safeBottom,
        window.visualViewport
          ? window.visualViewport.offsetTop + window.visualViewport.height
          : window.innerHeight,
      );
      const top = element.getBoundingClientRect().top + container.scrollTop;
      const padding =
        Number.parseFloat(
          getComputedStyle(element.closest<HTMLElement>(".app-page") ?? element).paddingBottom,
        ) || 0;
      const height = `${Math.max(0, bottom - top - padding)}px`;
      if (element.style.getPropertyValue("--workspace-available-height") !== height)
        element.style.setProperty("--workspace-available-height", height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    const toolbar = element.closest(".module-layout")?.querySelector(".module-topbar");
    if (toolbar) observer.observe(toolbar);
    const stopViewport = observeViewport(measure);
    return () => {
      observer.disconnect();
      stopViewport();
      element.style.removeProperty("--workspace-available-height");
    };
  }, [fill]);
  const workspace = (
    <div ref={ref} className="ui-master-detail" data-active={active} data-fill={fill}>
      <div
        className="ui-master-detail-navigation ui-context-pane"
        data-docked={variant === "workspace" ? "start" : undefined}
        data-sticky={!fill || undefined}
        onClickCapture={(event) => {
          if (event.target instanceof Element)
            trigger.current = event.target.closest<HTMLElement>("[data-pane-trigger]");
        }}
      >
        {navigation}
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
    <div className="ui-workspace-document">
      <Page>{children}</Page>
    </div>
  );
}
