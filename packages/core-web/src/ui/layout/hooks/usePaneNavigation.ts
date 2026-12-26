import { type MouseEvent, type RefObject, useLayoutEffect, useRef } from "react";

// po zmene filtru nebo smazani uz puvodni radek nemusi byt dostupny
function restorePaneFocus(pane: HTMLElement, trigger: HTMLElement | null) {
  function focus(target: HTMLElement) {
    if (target.matches(":disabled") || !target.getClientRects().length) return false;
    target.focus({ preventScroll: true });
    if (target.ownerDocument.activeElement !== target) return false;
    target.scrollIntoView({ block: "nearest", behavior: "instant" });
    return true;
  }
  if (trigger && pane.contains(trigger) && focus(trigger)) return;
  for (const selector of ["[data-pane-focus]", "[data-pane-trigger]"]) {
    for (const target of pane.querySelectorAll<HTMLElement>(selector)) {
      if (focus(target)) return;
    }
  }
}

// seznam a detail zustavaji pripojene i pri prepnuti na uzke obrazovce
export function usePaneNavigation(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  detailKey?: string,
) {
  const previous = useRef(active);
  const trigger = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const changed = previous.current !== active;
    previous.current = active;
    const panes = ref.current?.children;
    const next = panes?.[active ? 1 : 0];
    const other = panes?.[active ? 0 : 1];
    if (!(next instanceof HTMLElement)) return;
    if (other?.getClientRects().length) {
      // u dlouheho seznamu muze zacinat novy detail nad viditelnou oblasti
      if (active && detailKey) {
        const header = next.closest(".module-layout")?.querySelector(".module-topbar");
        if (next.getBoundingClientRect().top < (header?.getBoundingClientRect().bottom ?? 0))
          next.scrollIntoView({ block: "start", behavior: "instant" });
      }
      return;
    }
    if (!changed) return;
    restorePaneFocus(next, active ? null : trigger.current);
    if (!active) trigger.current = null;
  }, [ref, active, detailKey]);

  return function rememberTrigger(event: MouseEvent<HTMLElement>) {
    if (event.target instanceof Element)
      trigger.current = event.target.closest<HTMLElement>("[data-pane-trigger]");
  };
}
