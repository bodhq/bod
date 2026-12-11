import { useEffect, useRef, useState } from "react";

/** Keep every period visible; use the day agenda when columns would become unreadable. */
export function useTimetableLayout(periodCount: number, compact = false) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitsWeek, setFitsWeek] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      // planovaci platno ma kratsi popisky, osa dne zustava stejne siroka
      const minimum = compact
        ? Math.max(600, (5 + periodCount * 5) * rem)
        : Math.max(768, (6 + periodCount * 6.5) * rem);
      setFitsWeek(container.clientWidth >= minimum);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [periodCount, compact]);

  return { containerRef, fitsWeek };
}
