import type { RefObject } from "react";

import { useLayoutEffect, useState } from "react";

// velikost panelu se meni i pri zasunuti navigace nebo zvetseni pisma
export function useContainerMatch(
  ref: RefObject<HTMLElement | null>,
  minimumWidth: (rem: number) => number,
  initial: boolean | "viewport" = false,
) {
  // prvni odhad zabrani vykresleni celeho sirokeho pohledu na telefonu
  const [matches, setMatches] = useState(() => {
    if (initial !== "viewport") return initial;
    return typeof window === "undefined" || window.innerWidth >= minimumWidth(16);
  });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const root = element.ownerDocument.documentElement;
    const measure = () => {
      const width = element.clientWidth;
      if (!width) return;
      setMatches(width >= minimumWidth(Number.parseFloat(getComputedStyle(root).fontSize)));
    };
    measure();
    // prepnuti tabulky na seznam meni vysku korene. zapis odlozime mimo
    // aktualni cyklus ResizeObserver, aby webkit neztratil dalsi mereni.
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    observer.observe(root);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [ref, minimumWidth]);
  return matches;
}
