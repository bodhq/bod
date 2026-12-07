import { useLayoutEffect, useRef } from "react";

export function useActiveNavigation(
  activeKey: string | undefined,
  selector: string,
  enabled = true,
) {
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!enabled || !activeKey) return;
    const container = nav.current;
    if (!container) return;
    let active = true;
    const reveal = () => {
      if (!active || !window.matchMedia("(max-width: 1023px)").matches) return;
      const current = container.querySelector<HTMLElement>(selector);
      if (!current) return;
      const left =
        current.getBoundingClientRect().left -
        container.getBoundingClientRect().left +
        container.scrollLeft;
      container.scrollTo({
        left: Math.max(0, left - (container.clientWidth - current.offsetWidth) / 2),
        behavior: "auto",
      });
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(container);
    void document.fonts.ready.then(reveal);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [activeKey, selector, enabled]);
  return nav;
}
