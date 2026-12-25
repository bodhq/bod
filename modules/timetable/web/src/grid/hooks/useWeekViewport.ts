import { observeBarHeight } from "@bod/core";
import { useLayoutEffect, useRef, useState } from "react";

// u dlouheho dne sleduje zvyrazneni bunku bez prekresleni celeho rozvrhu
function trackAxes(table: HTMLTableElement, header: HTMLTableRowElement) {
  let tracked: HTMLTableCellElement | null = null;
  let headings: HTMLTableCellElement[] = [];
  function track(target: EventTarget | null) {
    const cell = target instanceof Element ? target.closest("td[data-slot]") : null;
    if (cell === tracked) return;
    for (const heading of headings) heading.removeAttribute("data-tracking");
    headings = [];
    tracked = cell instanceof HTMLTableCellElement && table.contains(cell) ? cell : null;
    if (!tracked) return;
    const day = tracked.parentElement?.querySelector("th");
    const period = header.cells[tracked.cellIndex];
    if (day && period) {
      headings = [day, period];
      for (const heading of headings) heading.setAttribute("data-tracking", "");
    }
  }
  const pointer = (event: PointerEvent) => {
    if (event.pointerType !== "touch") track(event.target);
  };
  const focus = (event: FocusEvent) => track(event.target);
  const clear = () => track(null);
  table.addEventListener("pointerover", pointer);
  table.addEventListener("pointerleave", clear);
  table.addEventListener("focusin", focus);
  table.addEventListener("focusout", clear);
  return () => {
    clear();
    table.removeEventListener("pointerover", pointer);
    table.removeEventListener("pointerleave", clear);
    table.removeEventListener("focusin", focus);
    table.removeEventListener("focusout", clear);
  };
}

// poloha patri rozvrhu, nikoli strance. navrat ze dne zachova prohlizene hodiny.
export function useWeekViewport(enabled: boolean, pending: boolean) {
  const viewport = useRef<HTMLElement>(null);
  const position = useRef<{ left: number; top: number } | null>(null);
  const [edges, setEdges] = useState({ earlier: false, later: false });

  useLayoutEffect(() => {
    const area = viewport.current;
    const table = area?.querySelector("table");
    const header = table?.tHead;
    const row = header?.rows[0];
    const corner = row?.cells[0];
    if (!enabled || !area || !table || !header || !row || !corner) return;
    const stopTracking = trackAxes(table, row);
    const stop = observeBarHeight(area, header, "--week-heading");
    const measure = () => {
      const earlier = area.scrollLeft > 1;
      const later = area.scrollLeft + area.clientWidth < area.scrollWidth - 1;
      setEdges((old) =>
        old.earlier === earlier && old.later === later ? old : { earlier, later },
      );
    };
    // do sirky za pripnutym dnem se musi vejit cele sloupce vcetne casu
    const resize = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      const space = area.clientWidth - corner.offsetWidth;
      const capacity = Math.max(1, Math.floor(space / (6.25 * rem)));
      area.style.setProperty("--week-capacity", String(capacity));
      measure();
    };
    resize();
    if (!pending) {
      const current = table.querySelector<HTMLElement>("td[data-current-cell]");
      if (position.current) {
        area.scrollTo({ ...position.current, behavior: "instant" });
      } else if (current) {
        const box = current.getBoundingClientRect();
        const bounds = area.getBoundingClientRect();
        area.scrollTo({
          left: box.right > bounds.right ? box.left - bounds.left - corner.offsetWidth : 0,
          top: Math.max(0, box.bottom - bounds.bottom),
          behavior: "instant",
        });
      }
    }
    const scroll = () => {
      if (!pending) position.current = { left: area.scrollLeft, top: area.scrollTop };
      measure();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(area);
    observer.observe(table);
    observer.observe(corner);
    area.addEventListener("scroll", scroll, { passive: true });
    measure();
    return () => {
      area.removeEventListener("scroll", scroll);
      observer.disconnect();
      stopTracking();
      stop();
    };
  }, [enabled, pending]);

  function shift(direction: -1 | 1) {
    const area = viewport.current;
    const row = area?.querySelector("thead tr");
    const corner = row?.querySelector("th");
    const width = corner?.nextElementSibling?.getBoundingClientRect().width;
    if (!area || !corner || !width) return;
    const visible = Math.floor((area.clientWidth - corner.offsetWidth + 1) / width);
    const step = Math.max(1, visible - 1);
    area.scrollTo({ left: (Math.round(area.scrollLeft / width) + direction * step) * width });
  }
  return { viewport, edges, shift };
}
