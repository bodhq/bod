import { useLayoutEffect, useRef } from "react";

import { motionReduced } from "../motion";

function moveSelection(
  container: HTMLElement,
  from: HTMLElement | null,
  to: HTMLElement | null,
  offset?: DOMMatrixReadOnly,
) {
  if (!from || !to || from === to || !container.contains(from)) return;
  if (
    !container.matches(
      '.nav-list, .ui-choice-group[data-variant="filter"], .ui-setting-row .ui-choice-group[data-layout="wrap"]',
    ) ||
    motionReduced()
  )
    return;
  // pres vzdalenou volbu ani pres dalsi radek neprejizdime
  if (from.nextElementSibling !== to && to.nextElementSibling !== from) return;
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  if (!end.width || !start.width || Math.abs(start.height - end.height) > 1) return;
  const dx = start.left - end.left;
  const dy = start.top - end.top;
  if (Math.abs(dx) > 1 && Math.abs(dy) > 1) return;
  // pri rychlem prepnuti pokracuj z aktualni polohy podkladu
  const x = dx + (offset?.e ?? 0);
  const y = dy + (offset?.f ?? 0);
  const scale = (start.width * (offset?.a ?? 1)) / end.width;
  const surface = to.querySelector<HTMLElement>(":scope > input + span") ?? to;
  surface.style.setProperty("--selection-from", `translate(${x}px,${y}px) scaleX(${scale})`);
  surface.setAttribute("data-moving-selection", "");
  const reset = () => {
    surface.removeEventListener("animationend", finish);
    surface.removeEventListener("animationcancel", finish);
    surface.removeAttribute("data-moving-selection");
    surface.style.removeProperty("--selection-from");
  };
  const finish = (event: AnimationEvent) => {
    if (event.target === surface && event.animationName === "bod-selection") reset();
  };
  surface.addEventListener("animationend", finish);
  surface.addEventListener("animationcancel", finish);
  return () => {
    if (!surface.hasAttribute("data-moving-selection")) return;
    const current = getComputedStyle(surface, "::before").transform;
    reset();
    return current && current !== "none" ? new DOMMatrixReadOnly(current) : undefined;
  };
}

export function useActiveNavigation<T extends HTMLElement = HTMLElement>(
  activeKey: string | undefined,
  selector: string,
  reveal: "tabs" | "nearest" | "vertical" | "selection" | "none" = "tabs",
) {
  const ref = useRef<T>(null);
  const previous = useRef<HTMLElement | null>(null);
  const offset = useRef<DOMMatrixReadOnly | undefined>(undefined);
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
      if (!target?.isConnected || target.closest("[inert]")) return;
      const vertical = reveal === "vertical";
      const size = vertical ? container.clientHeight : container.clientWidth;
      if (!size || (vertical ? container.scrollHeight : container.scrollWidth) <= size) return;
      const item = target.getBoundingClientRect();
      const bounds = container.getBoundingClientRect();
      const start = vertical ? item.top - bounds.top : item.left - bounds.left;
      const end = start + (vertical ? item.height : item.width) - size;
      if ((start >= 0 && end <= 0) || (start <= 0 && end >= 0)) return;
      const delta = start < 0 ? Math.max(start, end) : Math.min(start, end);
      if (vertical) container.scrollTop += delta;
      else container.scrollLeft += delta < 0 ? Math.floor(delta) : Math.ceil(delta);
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
