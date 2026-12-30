import type { RefObject } from "react";

import { useCallback } from "react";

// pro posuvnou plochu, ke ktere potrebuje pristup i klavesnice nebo navigace.
export function useScrollEdges<T extends HTMLElement>(
  ref: RefObject<T | null>,
  axis: "horizontal" | "vertical" = "vertical",
) {
  return useCallback(
    (element: T | null) => {
      ref.current = element;
      const stop =
        axis === "horizontal" ? observeHorizontalEdges(element) : observeScrollEdges(element);
      return () => {
        stop?.();
        if (ref.current === element) ref.current = null;
      };
    },
    [ref, axis],
  );
}

export function updateHorizontalEdges(list: HTMLElement) {
  const remaining = list.scrollWidth - list.clientWidth;
  list.toggleAttribute("data-scroll-start", remaining > 1 && list.scrollLeft > 1);
  list.toggleAttribute("data-scroll-end", remaining - list.scrollLeft > 1);
}

function observeHorizontalEdges(list: HTMLElement | null) {
  if (!list) return;
  const update = () => updateHorizontalEdges(list);
  update();
  const stop = observeListSize(list, update);
  return () => {
    stop();
    list.removeAttribute("data-scroll-start");
    list.removeAttribute("data-scroll-end");
  };
}

// prekryv patri jen na okraj, za kterym pokracuje seznam
export function observeScrollEdges(list: HTMLElement | null) {
  if (!list) return;
  const underlay = list.matches(".app-sidebar > .nav-list:not(.sidebar-overview), [data-underlay]")
    ? observeFrame(list)
    : undefined;
  let scrollable = false;
  const update = (event?: Event) => {
    if (!event) {
      scrollable = ["auto", "scroll"].includes(getComputedStyle(list).overflowY);
      underlay?.schedule();
    }
    updateScrollEdges(list, scrollable);
  };

  update();
  const stop = observeListSize(list, update);
  return () => {
    stop();
    underlay?.stop();
    list.removeAttribute("data-fade-top");
    list.removeAttribute("data-fade-bottom");
  };
}

// zmena polozek muze ovlivnit rozsah posuvu i pri stejne velikosti seznamu
export function observeListSize(list: HTMLElement, update: () => void, frame?: HTMLElement) {
  // vyska skupiny se meni i pri nezmenene vysce okna seznamu
  const sizes = new ResizeObserver(() => update());
  const observeRows = () => {
    sizes.disconnect();
    sizes.observe(list);
    if (frame) sizes.observe(frame);
    for (const row of list.children) sizes.observe(row);
  };
  // Po odebrání posledního řádku nemusí změnit velikost žádný sledovaný prvek.
  const rows = new MutationObserver(() => {
    observeRows();
    update();
  });
  rows.observe(list, { childList: true, attributeFilter: ["class", "data-scroll-all"] });
  observeRows();
  list.addEventListener("scroll", update, { passive: true });
  return () => {
    rows.disconnect();
    sizes.disconnect();
    list.removeEventListener("scroll", update);
  };
}

export function updateScrollEdges(list: HTMLElement, scrollable = true) {
  const remaining = scrollable ? list.scrollHeight - list.clientHeight : 0;
  list.toggleAttribute("data-fade-top", remaining > 1 && list.scrollTop > 1);
  list.toggleAttribute("data-fade-bottom", remaining > 1 && remaining - list.scrollTop > 1);
}

// Pevné sourozence měříme jen při změně rozložení, nikdy při posuvu.
function observeFrame(list: HTMLElement) {
  const frame = list.parentElement;
  if (!frame) return;
  let pending = 0;
  const measure = () => {
    pending = 0;
    const style = getComputedStyle(list);
    const enabled =
      style.overflowY === "auto" &&
      list.clientHeight > 0 &&
      list.scrollHeight > list.clientHeight + 1;
    const start = enabled ? list.offsetTop - Number.parseFloat(style.marginTop) : 0;
    const end = enabled
      ? frame.clientHeight -
        list.offsetTop -
        list.offsetHeight -
        Number.parseFloat(style.marginBottom)
      : 0;
    for (const [name, value] of [
      ["--under-start", start],
      ["--under-end", end],
    ] as const) {
      const px = `${Math.max(0, Math.round(value))}px`;
      if (frame.style.getPropertyValue(name) !== px) frame.style.setProperty(name, px);
    }
  };
  const schedule = () => {
    if (!pending) pending = requestAnimationFrame(measure);
  };
  const stop = observeListSize(frame, schedule);
  measure();
  return {
    schedule,
    stop() {
      stop();
      cancelAnimationFrame(pending);
      frame.style.removeProperty("--under-start");
      frame.style.removeProperty("--under-end");
    },
  };
}
