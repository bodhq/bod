import type { ReactNode } from "react";

import { useLayoutEffect, useRef } from "react";

export function MasterDetail({
  navigation,
  children,
  active,
  fill = false,
}: {
  navigation: ReactNode;
  children: ReactNode;
  active: boolean;
  fill?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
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
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [fill]);
  return (
    <div className="ui-master-detail-shell">
      <div ref={ref} className="ui-master-detail" data-active={active} data-fill={fill}>
        <div className="ui-master-detail-navigation">{navigation}</div>
        <div className="ui-master-detail-content">{children}</div>
      </div>
    </div>
  );
}
