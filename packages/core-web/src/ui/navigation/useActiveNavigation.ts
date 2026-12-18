import { useLayoutEffect, useRef } from "react";

import { motionReduced } from "../motion";

function moveSelection(container: HTMLElement, from: HTMLElement | null, to: HTMLElement | null) {
  if (!from || !to || from === to || !container.contains(from)) return;
  if (!container.matches('.nav-list, .ui-choice-group[data-variant="filter"]') || motionReduced())
    return;
  if (from.parentElement !== to.parentElement) return;
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  if (!end.width || !start.width || Math.abs(start.height - end.height) > 1) return;
  const dx = start.left - end.left;
  const dy = start.top - end.top;
  if (
    (Math.abs(dx) > 1 && Math.abs(dy) > 1) ||
    Math.hypot(dx, dy) > 2 * Math.max(start.width, end.width, end.height)
  )
    return;
  const surface = to.querySelector<HTMLElement>(":scope > input + span") ?? to;
  surface.style.setProperty(
    "--selection-from",
    `translate(${dx}px,${dy}px) scaleX(${start.width / end.width})`,
  );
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
  return reset;
}

export function useActiveNavigation<T extends HTMLElement = HTMLElement>(
  activeKey: string | undefined,
  selector: string,
  reveal: "tabs" | "nearest" | "vertical" | "none" = "tabs",
) {
  const ref = useRef<T>(null);
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const container = ref.current;
    if (!container || reveal === "none") return;
    const selected =
      activeKey === undefined ? null : container.querySelector<HTMLElement>(selector);
    const last = previous.current;
    previous.current = selected;
    if (!selected && reveal !== "tabs") return;
    const collapsed = selected?.closest("[inert]");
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
    show();
    const resetMotion = moveSelection(container, last, selected);
    const showFocused = () => {
      if (container.querySelector(":focus-visible")) show();
    };
    if (reveal === "tabs") container.addEventListener("focusin", showFocused);
    const observer = new ResizeObserver(show);
    observer.observe(container);
    if (selected) observer.observe(selected);
    if (collapsed) observer.observe(collapsed);
    return () => {
      resetMotion?.();
      container.removeEventListener("focusin", showFocused);
      observer.disconnect();
    };
  }, [activeKey, selector, reveal]);
  return ref;
}
