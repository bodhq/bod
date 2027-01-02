import type { PointerEvent as ReactPointerEvent } from "react";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

type Drop = {
  onPlace?: () => void;
  problem?: string;
  warning?: string;
  hint?: string;
  highlight?: HTMLElement;
};

type Resolve = (element: Element) => Drop | undefined;

// vodorovny posun je jen pro platna, ktera ho pri tahu potrebuji
function scrollInlineEdge(element: Element, x: number) {
  const area = element.closest<HTMLElement>("[data-drag-scroll]");
  if (!area || area.scrollWidth <= area.clientWidth) return false;
  const rect = area.getBoundingClientRect();
  const inset = Number.parseFloat(getComputedStyle(area).scrollPaddingInlineStart) || 0;
  const left = Math.max(0, rect.left + inset);
  const right = Math.min(innerWidth, rect.right);
  const edge = Math.min(48, (right - left) / 5);
  const speed = x < left + edge ? -8 : x > right - edge ? 8 : 0;
  if (!speed) return false;
  const before = area.scrollLeft;
  area.scrollBy({ left: speed, behavior: "instant" });
  return before !== area.scrollLeft;
}

function scrollEdge(element: Element, y: number) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const root = node === document.scrollingElement;
    if (
      node.scrollHeight <= node.clientHeight ||
      (!root && !["auto", "scroll"].includes(getComputedStyle(node).overflowY))
    )
      continue;
    const rect = node.getBoundingClientRect();
    const top = root ? 0 : Math.max(0, rect.top);
    const bottom = root ? innerHeight : Math.min(innerHeight, rect.bottom);
    const edge = Math.min(56, (bottom - top) / 5);
    const speed = y < top + edge ? -8 : y > bottom - edge ? 8 : 0;
    if (!speed) return false;
    const before = node.scrollTop;
    node.scrollTop += speed;
    if (before !== node.scrollTop) return true;
  }
  return false;
}

// cil se vyhodnoti znovu pri pusteni, i kdyz se behem tahu zmenila data
export function usePointerDrag<T extends object>() {
  const [active, setActive] = useState<T>();
  const targets = useRef(new Map<HTMLElement, Resolve>());
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  function target(resolve: Resolve) {
    return (node: HTMLElement | null) => {
      if (!node) return;
      targets.current.set(node, resolve);
      return () => {
        targets.current.delete(node);
      };
    };
  }
  function start(
    event: ReactPointerEvent<HTMLElement>,
    item: T,
    label: string,
    options?: {
      onStart?: () => void;
      onCancel?: () => void;
      onHover?: (element: Element | null) => void;
      onHint?: (hint: string) => void;
    },
  ) {
    if (!event.isPrimary || event.button !== 0 || stop.current) return;
    if (event.pointerType !== "mouse" && !(event.target as Element).closest(".ui-drag-handle"))
      return;
    const { pointerId, clientX, clientY, currentTarget } = event;
    const controller = new AbortController();
    const listener = { signal: controller.signal, capture: true };
    let x = clientX,
      y = clientY,
      frame = 0;
    let ghost: HTMLElement | undefined, highlighted: HTMLElement | undefined;
    function inspect(element: Element | null) {
      if (!element) return;
      for (
        let node: HTMLElement | null =
          element instanceof HTMLElement ? element : element.parentElement;
        node;
        node = node.parentElement
      ) {
        const resolve = targets.current.get(node);
        if (resolve) {
          const action = resolve(element);
          if (action) return { highlight: node, ...action };
          return;
        }
      }
    }
    const render = () => {
      frame = 0;
      if (!ghost) return;
      const element = document.elementFromPoint(x, y);
      options?.onHover?.(element);
      const action = inspect(element);
      const blocked = !!action && (!!action.problem || !action.onPlace);
      ghost.toggleAttribute("data-blocked", blocked);
      if (highlighted && highlighted !== action?.highlight) delete highlighted.dataset.drop;
      highlighted = action?.highlight;
      if (highlighted)
        highlighted.dataset.drop = blocked ? "blocked" : action?.warning ? "warning" : "ready";
      options?.onHint?.(action?.problem ?? action?.warning ?? action?.hint ?? "");
      const left = Math.max(0, Math.min(innerWidth - ghost.offsetWidth, x - ghost.offsetWidth / 2));
      ghost.style.transform = `translate3d(${left}px,${y > ghost.offsetHeight + 24 ? y - ghost.offsetHeight - 18 : y + 18}px,0)`;
      if (element) {
        const horizontal = scrollInlineEdge(element, x);
        if (scrollEdge(element, y) || horizontal) frame = requestAnimationFrame(render);
      }
    };
    const finish = (up?: PointerEvent) => {
      if (up && up.pointerId !== pointerId) return;
      controller.abort();
      stop.current = undefined;
      cancelAnimationFrame(frame);
      if (!ghost) return;
      const action = up && inspect(document.elementFromPoint(up.clientX, up.clientY));
      if (highlighted) delete highlighted.dataset.drop;
      ghost.remove();
      options?.onHover?.(null);
      setActive(undefined);
      // klik po pusteni by jinak otevrel puvodni radek nebo potvrdil cil
      const clicks = new AbortController();
      const untilNextPress = { capture: true, signal: clicks.signal };
      window.addEventListener(
        "click",
        (click) => {
          if (!click.detail) return;
          click.preventDefault();
          click.stopImmediatePropagation();
          clicks.abort();
        },
        untilNextPress,
      );
      window.addEventListener("pointerdown", () => clicks.abort(), untilNextPress);
      window.setTimeout(() => clicks.abort(), 1000);
      if (action?.onPlace && !action.problem) action.onPlace();
      else options?.onCancel?.();
    };
    const cancel = () => finish();
    stop.current = cancel;
    window.addEventListener(
      "pointermove",
      (move) => {
        if (move.pointerId !== pointerId) return;
        if (move.pointerType === "mouse" && !(move.buttons & 1)) return cancel();
        x = move.clientX;
        y = move.clientY;
        if (!ghost) {
          if (Math.hypot(x - clientX, y - clientY) < 6) return;
          ghost = document.createElement("span");
          ghost.className = "ui-drag-preview";
          ghost.ariaHidden = "true";
          ghost.textContent = label;
          (currentTarget.closest("dialog") ?? document.body).append(ghost);
          // i rychly tah potrebuje mit cile zaregistrovane pred prvnim pointerup
          flushSync(() => {
            setActive(item);
            options?.onStart?.();
          });
        }
        if (!frame) frame = requestAnimationFrame(render);
      },
      listener,
    );
    window.addEventListener("pointerup", finish, listener);
    window.addEventListener(
      "pointercancel",
      (e) => {
        if (e.pointerId === pointerId) cancel();
      },
      listener,
    );
    window.addEventListener("pagehide", cancel, listener);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) cancel();
      },
      listener,
    );
    window.addEventListener(
      "lostpointercapture",
      (e) => {
        if (e.pointerId === pointerId) cancel();
      },
      listener,
    );
    // zmena fokusu mezi ovladaci pri stisku nesmi zrusit tah
    window.addEventListener("blur", cancel, { signal: controller.signal });
    window.addEventListener(
      "keydown",
      (key) => {
        if (key.key === "Escape" && ghost) {
          key.preventDefault();
          key.stopPropagation();
          cancel();
        }
      },
      listener,
    );
  }
  return { active, start, target };
}
