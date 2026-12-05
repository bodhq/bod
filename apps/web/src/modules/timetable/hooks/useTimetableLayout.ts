"use client";

import { useEffect, useRef, useState } from "react";

/** Keep every period visible; use the day agenda when columns would become unreadable. */
export function useTimetableLayout(periodCount: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitsWeek, setFitsWeek] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      // Allow 6 rem for the day axis and at least 6.5 rem for each lesson.
      setFitsWeek(container.clientWidth >= Math.max(768, (6 + periodCount * 6.5) * rem));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [periodCount]);

  return { containerRef, fitsWeek };
}
