import { useContainerMatch } from "@bod/core";
import { useRef } from "react";

// panel potrebuje aspon 18 rem, zbytek patri ose dne a viditelnym hodinam
const minimumWidth = (rem: number) => 56 * rem;

export function useTimetableLayout() {
  const containerRef = useRef<HTMLDivElement>(null);
  const fitsSidebar = useContainerMatch(containerRef, minimumWidth, "viewport");
  return { containerRef, fitsSidebar };
}
