import { useContainerMatch } from "@bod/core";
import { useCallback, useRef } from "react";

export function useTimetableLayout(
  periodCount: number,
  mode: "schedule" | "compact" | "workbench",
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const minimumWidth = useCallback(
    (rem: number) => {
      // planovaci platno ma kratsi popisky, osa dne zustava stejne siroka
      if (mode === "schedule") return Math.max(768, (6 + periodCount * 6.25) * rem);
      const compact = Math.max(640, (4 + periodCount * 5.2) * rem);
      // bocni panel, mezera a okraje platna maji vlastni rezervu
      return mode === "workbench" ? Math.max(60 * rem, compact + 18 * rem) : compact;
    },
    [periodCount, mode],
  );
  const fitsWeek = useContainerMatch(containerRef, minimumWidth, "viewport");
  return { containerRef, fitsWeek };
}
