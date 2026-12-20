import { useLayoutEffect, useRef } from "react";

import { usePathname } from "../../routing";

export function useAuthLayout() {
  const viewport = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const previous = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const view = viewport.current;
    if (!view) return;
    const top = view.offsetTop;
    if (window.scrollY !== top) window.scrollTo({ top, behavior: "instant" });
    if (previous.current === pathname) return;
    previous.current = pathname;
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  useLayoutEffect(() => {
    const view = viewport.current;
    if (!view?.parentElement || !CSS.supports("-webkit-touch-callout", "none")) return;
    let inset = view.offsetTop;
    const observer = new ResizeObserver(() => {
      // pri otoceni na vysku se nad formularem objevi prostor pro sklo
      const top = view.offsetTop;
      if (top && !inset && window.scrollY < top) window.scrollTo({ top, behavior: "instant" });
      inset = top;
      view.toggleAttribute("data-fits", view.offsetHeight <= window.innerHeight);
    });
    observer.observe(view.parentElement, { box: "border-box" });
    return () => observer.disconnect();
  }, []);
  return { viewport, main };
}
