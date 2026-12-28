import type { RefObject } from "react";

import { useCallback } from "react";

// pro posuvnou plochu, ke ktere potrebuje pristup i klavesnice nebo navigace.
export function useScrollEdges<T extends HTMLElement>(ref: RefObject<T | null>) {
  return useCallback(
    (element: T | null) => {
      ref.current = element;
      const stop = observeScrollEdges(element);
      return () => {
        stop?.();
        if (ref.current === element) ref.current = null;
      };
    },
    [ref],
  );
}

// prekryv patri jen na okraj, za kterym pokracuje seznam
export function observeScrollEdges(list: HTMLElement | null) {
  if (!list) return;
  let scrollable = false;
  const update = (event?: Event) => {
    if (!event) scrollable = ["auto", "scroll"].includes(getComputedStyle(list).overflowY);
    const remaining = scrollable ? list.scrollHeight - list.clientHeight : 0;
    list.toggleAttribute("data-fade-top", remaining > 1 && list.scrollTop > 1);
    list.toggleAttribute("data-fade-bottom", remaining > 1 && remaining - list.scrollTop > 1);
  };

  const stop = observeListSize(list, update);
  return () => {
    stop();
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
  const rows = new MutationObserver(observeRows);
  rows.observe(list, { childList: true });
  observeRows();
  list.addEventListener("scroll", update, { passive: true });
  return () => {
    rows.disconnect();
    sizes.disconnect();
    list.removeEventListener("scroll", update);
  };
}
