import { useEffect, useRef } from "react";

export function useAuthViewport() {
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewport.current || !CSS.supports("-webkit-touch-callout", "none")) return;
    const view = viewport.current;

    // safari muze i pri overflow: hidden predat tah z formulare dokumentu
    let lastY: number | undefined;
    function start(event: TouchEvent) {
      lastY =
        event.touches.length === 1 && getComputedStyle(view).scrollSnapAlign === "start"
          ? event.touches[0]?.clientY
          : undefined;
    }

    function move(event: TouchEvent) {
      if (event.touches.length !== 1) {
        lastY = undefined;
        return;
      }
      const y = event.touches[0]?.clientY;
      if (!event.cancelable || lastY === undefined || y === undefined) return;
      const delta = lastY - y;
      lastY = y;
      if (!delta) return;

      // zvetseni a posun nad softwarovou klavesnici obsluhuje prohlizec
      const visual = window.visualViewport;
      if (
        visual &&
        (visual.scale > 1 ||
          (document.activeElement?.matches("input, textarea") &&
            Math.round(visual.height) < view.clientHeight))
      )
        return;

      const limit = view.scrollHeight - view.clientHeight;
      if (delta < 0 ? view.scrollTop <= 0 : view.scrollTop >= limit - 1) event.preventDefault();
    }

    view.addEventListener("touchstart", start, { passive: true });
    view.addEventListener("touchmove", move, { passive: false });
    return () => {
      view.removeEventListener("touchstart", start);
      view.removeEventListener("touchmove", move);
    };
  }, []);

  return viewport;
}
