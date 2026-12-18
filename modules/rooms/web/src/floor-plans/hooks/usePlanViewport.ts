import type { SchoolBuilding } from "../school-plan";

import { useLayoutEffect, useRef, useState } from "react";

export const buildingWidth = 308;
const padding = 16;

export function usePlanViewport(buildings: SchoolBuilding[]) {
  const viewport = useRef<HTMLElement>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const [dimensions, measure] = useState({
    width: 0,
    height: 0,
    heights: {} as Record<string, number>,
  });
  const [camera, position] = useState<{ x: number; y: number; zoom: number } | null>(null);
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    function update() {
      if (!node) return;
      const heights = Object.fromEntries(
        [...elements.current].map(([id, el]) => [id, el.offsetHeight]),
      );
      const next = { width: node.clientWidth, height: node.clientHeight, heights };
      measure((old) =>
        old.width === next.width &&
        old.height === next.height &&
        JSON.stringify(old.heights) === JSON.stringify(heights)
          ? old
          : next,
      );
    }
    const observer = new ResizeObserver(update);
    observer.observe(node);
    for (const building of buildings) {
      const node = elements.current.get(building.id);
      if (node) observer.observe(node);
    }
    update();
    return () => observer.disconnect();
  }, [buildings]);
  const { width, height, heights } = dimensions;
  const compact = width < buildingWidth * 2 + padding * 3;
  const left = Math.min(...buildings.map((b) => b.x));
  const top = Math.min(...buildings.map((b) => b.y));
  const right = Math.max(...buildings.map((b) => b.x + buildingWidth));
  const bottom = Math.max(...buildings.map((b) => b.y + (heights[b.id] ?? 300)));
  const fit = Math.max(
    0.01,
    Math.min(1, (width - 2 * padding) / (right - left), (height - 2 * padding) / (bottom - top)),
  );
  const scale =
    fit < 0.76 ? Math.min(1, Math.max(0.76, (width - 2 * padding) / buildingWidth)) : fit;
  const frame = (zoom: number) => ({
    x: Math.max(padding, (width - (right - left) * zoom) / 2) - left * zoom,
    y: Math.max(padding, (height - (bottom - top) * zoom) / 2) - top * zoom,
    zoom,
  });
  const current = camera ?? frame(scale);
  const { zoom } = current;
  const changeZoom = (step: number) => {
    const next = Math.max(Math.min(fit, 0.5), Math.min(1.75, zoom + step));
    position({
      x: width / 2 - ((width / 2 - current.x) * next) / zoom,
      y: height / 2 - ((height / 2 - current.y) * next) / zoom,
      zoom: next,
    });
  };
  const reveal = (element: HTMLElement) => {
    const node = viewport.current;
    if (!node || compact) return;
    const box = element.getBoundingClientRect();
    const area = node.getBoundingClientRect();
    if (
      box.top < area.top ||
      box.bottom > area.bottom ||
      box.left < area.left ||
      box.right > area.right
    ) {
      position({
        zoom,
        x: current.x + (area.left + area.right - box.left - box.right) / 2,
        y: current.y + (area.top + area.bottom - box.top - box.bottom) / 2,
      });
    }
  };
  return {
    compact,
    viewport,
    elements,
    heights,
    zoom,
    pan: current,
    setPan: (x: number, y: number) => position({ x, y, zoom }),
    reveal,
    changeZoom,
    minZoom: Math.min(fit, 0.5),
    fitAll: () => position(frame(fit)),
    reset: () => position(null),
  };
}
