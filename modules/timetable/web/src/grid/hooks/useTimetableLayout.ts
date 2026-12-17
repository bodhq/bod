import { useLayoutEffect, useRef, useState } from "react";

export function useTimetableLayout(
  periodCount: number,
  mode: "schedule" | "compact" | "workbench",
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitsWeek, setFitsWeek] = useState(true);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      if (!container.clientWidth) return;
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      // planovaci platno ma kratsi popisky, osa dne zustava stejne siroka
      const minimum =
        mode === "schedule"
          ? Math.max(768, (6 + periodCount * 6.25) * rem)
          : Math.max(640, (4 + periodCount * 5.2) * rem);
      // bocni panel, mezera a okraje platna maji vlastni rezervu
      const required = mode === "workbench" ? Math.max(60 * rem, minimum + 18 * rem) : minimum;
      setFitsWeek(container.clientWidth >= required);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [periodCount, mode]);

  return { containerRef, fitsWeek };
}
