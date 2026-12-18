import type { ReactNode } from "react";

import { useLayoutEffect, useRef } from "react";

import { playMotion } from "../motion";
import { Page } from "./Page";
import { PanelContent, PanelHeader } from "./Panel";

export function MasterDetail({
  navigation,
  children,
  active,
  fill = false,
  variant = "default",
}: {
  navigation: ReactNode;
  children: ReactNode;
  active: boolean;
  fill?: boolean;
  variant?: "default" | "workspace";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef(active);
  useLayoutEffect(() => {
    if (previous.current === active) return;
    previous.current = active;
    const panes = ref.current?.children;
    const next = panes?.[active ? 1 : 0];
    const other = panes?.[active ? 0 : 1];
    if (!(next instanceof HTMLElement) || other?.getClientRects().length) return;
    const motion = playMotion(
      next,
      [
        { translate: active ? "12px" : "-12px", opacity: 0.84 },
        { translate: "0", opacity: 1 },
      ],
      "surface",
    );
    return () => motion?.cancel();
  }, [active]);
  useLayoutEffect(() => {
    const element = ref.current;
    const container = element?.closest<HTMLElement>(".app-main");
    if (!fill || !element || !container) return;
    const measure = () => {
      const bottom = Math.min(
        container.getBoundingClientRect().bottom,
        window.visualViewport
          ? window.visualViewport.offsetTop + window.visualViewport.height
          : window.innerHeight,
      );
      const top = element.getBoundingClientRect().top + container.scrollTop;
      const padding =
        Number.parseFloat(
          getComputedStyle(element.closest<HTMLElement>(".app-page") ?? container).paddingBottom,
        ) || 0;
      element.style.setProperty(
        "--workspace-available-height",
        `${Math.max(0, bottom - top - padding)}px`,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    const toolbar = element.closest(".module-layout")?.querySelector(".module-topbar");
    if (toolbar) observer.observe(toolbar);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
    };
  }, [fill]);
  const workspace = (
    <div ref={ref} className="ui-master-detail" data-active={active} data-fill={fill}>
      <div className="ui-master-detail-navigation">{navigation}</div>
      <div className="ui-master-detail-content">{children}</div>
    </div>
  );
  return (
    <div className="ui-master-detail-shell" data-variant={variant}>
      {workspace}
    </div>
  );
}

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
          actionLayout="fixed"
          truncateTitle={typeof title === "string"}
        />
      </PanelContent>
    </div>
  );
}

export function WorkspaceDocument({ children }: { children: ReactNode }) {
  return (
    <div className="ui-workspace-document">
      <Page>{children}</Page>
    </div>
  );
}
