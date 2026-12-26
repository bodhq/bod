import { type RefObject, useLayoutEffect } from "react";

import { observeViewport } from "../viewport";

// pro pracovni plochy vyplnujici zbytek okna pod navigaci
export function useWorkspaceHeight(ref: RefObject<HTMLElement | null>, fill: boolean) {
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
  }, [ref, fill]);
}
