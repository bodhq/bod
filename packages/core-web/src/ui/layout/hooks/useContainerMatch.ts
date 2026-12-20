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
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(root);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref, minimumWidth]);
  return matches;
}
