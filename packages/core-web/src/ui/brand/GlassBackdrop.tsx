import { useEffect, useRef } from "react";

import { motionReduced } from "../motion";

// pro pozadi vstupni obrazovky, nepridavej dalsi vrstvu pod jednotlive panely.
export function GlassBackdrop({ className }: { className: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let active = false;
    let dispose: (() => void) | undefined;

    function sync() {
      const enable = visible && !motionReduced();
      if (enable === active) return;
      active = enable;
      if (!enable) {
        dispose?.();
        dispose = undefined;
        return;
      }
      // bez akcelerace zustane stejny zaber jako na prvnim snimku
      import("./glass")
        .then(({ mountGlass }) => {
          if (active && ref.current && !dispose) dispose = mountGlass(ref.current);
        })
        .catch(() => undefined);
    }

    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    });
    const settings = new MutationObserver(sync);
    settings.observe(document.documentElement, { attributeFilter: ["data-reduce-motion"] });
    viewport.observe(host);
    motion.addEventListener("change", sync);
    return () => {
      active = false;
      viewport.disconnect();
      settings.disconnect();
      motion.removeEventListener("change", sync);
      dispose?.();
    };
  }, []);

  return <div ref={ref} className={className} aria-hidden="true" />;
}
