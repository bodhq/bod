import { useLayoutEffect, useRef } from "react";

import { motionReduced } from "../motion";
import { revealItem } from "./reveal";

type SelectionOffset = { left: number; right: number };

function moveSelection(
  container: HTMLElement,
  from: HTMLElement | null,
  to: HTMLElement | null,
  offset?: SelectionOffset,
) {
  if (!from || !to || from === to || !container.contains(from)) return;
  if (
    !container.matches(
      '.nav-list[data-orientation="horizontal"], .ui-choice-group:is([data-layout="scroll"], [data-layout="wrap"])',
    ) ||
    motionReduced() ||
    window.matchMedia("(forced-colors: active)").matches
  )
    return;
  // mezi radky pouze prolneme barvy, aby podklad neprejel pres jine ovladace
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  if (!start.width || !end.width) return;
  const sameRow = Math.abs(start.top - end.top) <= 1 && Math.abs(start.bottom - end.bottom) <= 1;
  const surface = to.querySelector<HTMLElement>(":scope > input + span") ?? to;
  // oba okraje se pohybuji samostatne, polomer rohu a obrys se nenatahuji
  const left = start.left - end.left + (offset?.left ?? 0);
  const right = end.right - start.right + (offset?.right ?? 0);
  if (sameRow) {
    surface.style.setProperty("--selection-left", `${left}px`);
    surface.style.setProperty("--selection-right", `${right}px`);
  }
  const animation = sameRow ? "bod-selection" : "bod-selection-fade";
  surface.setAttribute("data-moving-selection", sameRow ? "slide" : "fade");
  const reset = () => {
    surface.removeEventListener("animationend", finish);
    surface.removeEventListener("animationcancel", finish);
    surface.removeAttribute("data-moving-selection");
    surface.style.removeProperty("--selection-left");
    surface.style.removeProperty("--selection-right");
  };
  const finish = (event: AnimationEvent) => {
    if (event.target === surface && event.animationName === animation) reset();
  };
  surface.addEventListener("animationend", finish);
  surface.addEventListener("animationcancel", finish);
  return () => {
    if (!surface.hasAttribute("data-moving-selection")) return;
    const current = getComputedStyle(surface, "::before");
    const left = Number.parseFloat(current.left);
    const right = Number.parseFloat(current.right);
    reset();
    return Number.isFinite(left) && Number.isFinite(right) ? { left, right } : undefined;
  };
}

export function useActiveNavigation<T extends HTMLElement = HTMLElement>(
  activeKey: string | undefined,
  selector: string,
  reveal: "tabs" | "nearest" | "vertical" | "selection" | "none" = "tabs",
) {
  const ref = useRef<T>(null);
  const previous = useRef<HTMLElement | null>(null);
  const offset = useRef<SelectionOffset | undefined>(undefined);
  useLayoutEffect(() => {
    const container = ref.current;
    if (!container || reveal === "none") return;
    const selected =
      activeKey === undefined ? null : container.querySelector<HTMLElement>(selector);
    const last = previous.current;
    const interrupted = offset.current;
    previous.current = selected;
    offset.current = undefined;
    if (!selected && reveal !== "tabs") return;
    if (reveal === "selection") {
      const stop = moveSelection(container, last, selected, interrupted);
      return () => {
        offset.current = stop?.();
      };
    }
    const collapsed = selected?.closest("[inert]");
    const tabs = reveal === "tabs";
    // zvyrazneni okraju nevyzaduje prekresleni navigace v reactu
    const updateEdges = () => {
      if (!tabs) return;
      const remaining = container.scrollWidth - container.clientWidth;
      container.toggleAttribute("data-scroll-start", container.scrollLeft > 1);
      container.toggleAttribute("data-scroll-end", remaining - container.scrollLeft > 1);
    };
    // viditelnou volbu nech pod kurzorem i pri rychlem prepinani
    const show = () => {
      const focused = reveal === "tabs" ? container.querySelector(":focus-visible") : null;
      const target = focused ?? selected;
      revealItem(container, target, reveal === "vertical" ? "vertical" : "horizontal");
    };
    const refresh = () => {
      show();
      updateEdges();
    };
    refresh();
    const resetMotion = moveSelection(container, last, selected, interrupted);
    const showFocused = () => {
      if (container.querySelector(":focus-visible")) show();
    };
    if (tabs) {
      container.addEventListener("focusin", showFocused);
      container.addEventListener("scroll", updateEdges, { passive: true });
    }
    const observer = new ResizeObserver(refresh);
    observer.observe(container);
    if (selected) observer.observe(selected);
    if (collapsed) observer.observe(collapsed);
    return () => {
      offset.current = resetMotion?.();
      container.removeEventListener("focusin", showFocused);
      container.removeEventListener("scroll", updateEdges);
      container.removeAttribute("data-scroll-start");
      container.removeAttribute("data-scroll-end");
      observer.disconnect();
    };
  }, [activeKey, selector, reveal]);
  return ref;
}
