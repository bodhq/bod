import { useLayoutEffect, useRef, useState } from "react";

import { playMotion } from "../../ui/motion";

type Point = { x: number; y: number };
type Gesture = Event & { scale: number; clientX: number; clientY: number };
const center = { x: 0, y: 0 };
const maxZoom = 6;
const step = 1.25;

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function constrain(value: number, content: number, viewport: number) {
  const edge = Math.max(0, (content - viewport) / 2);
  return Math.min(edge, Math.max(-edge, value));
}

export function useMediaZoom(ready: boolean) {
  const stage = useRef<HTMLDivElement>(null);
  const [percent, setPercent] = useState(100);
  const change = useRef<(direction: number) => void>(() => {});

  useLayoutEffect(() => {
    const area = stage.current;
    const media = area?.querySelector<HTMLElement>("img, canvas");
    const dialog = area?.closest("dialog");
    if (!area || !media || !dialog || !ready) return;
    let scale = 1;
    let offset = center;
    const pointers = new Map<number, Point>();
    let tap: Point | undefined;
    let lastTap: { at: number; point: Point } | undefined;
    let gestureScale = 0;
    let motion: Animation | undefined;

    const point = (event: { clientX: number; clientY: number }) => {
      const rect = area.getBoundingClientRect();
      return {
        x: event.clientX - rect.x - rect.width / 2,
        y: event.clientY - rect.y - rect.height / 2,
      };
    };

    // bod pod kurzorem nebo mezi prsty zustane pri priblizeni na stejnem miste
    const apply = (next: number, from = center, to = from, animate = false) => {
      const zoom = next < 1.005 ? 1 : Math.min(maxZoom, next);
      const start = animate ? getComputedStyle(media).transform : "";
      motion?.cancel();
      const ratio = zoom / scale;
      offset = {
        x: constrain(
          to.x + (offset.x - from.x) * ratio,
          media.offsetWidth * zoom,
          area.clientWidth,
        ),
        y: constrain(
          to.y + (offset.y - from.y) * ratio,
          media.offsetHeight * zoom,
          area.clientHeight,
        ),
      };
      scale = zoom;
      media.style.transform = `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`;
      motion = animate
        ? playMotion(media, [{ transform: start }, { transform: media.style.transform }], "fast")
        : undefined;
      area.classList.toggle("media-zoomed", scale > 1);
      area.toggleAttribute("data-viewer-space", scale === 1);
      setPercent(Math.round(scale * 100));
    };

    apply(1);
    change.current = (direction) =>
      apply(direction ? scale * step ** direction : 1, center, center, true);
    const resize = new ResizeObserver(() => apply(scale));
    resize.observe(area);
    resize.observe(media);

    const wheel = (event: WheelEvent) => {
      if (!event.cancelable) return;
      event.preventDefault();
      if (gestureScale || pointers.size > 1) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? area.clientHeight : 1;
      const delta = event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.0025);
      apply(scale * Math.exp(-Math.max(-0.5, Math.min(0.5, delta))), point(event));
    };

    // safari na macu posila misto ctrl+wheel vlastni udalosti s pomerem od zacatku gesta
    const gesture = (event: Event) => {
      event.preventDefault();
      const pinch = event as Gesture;
      if (event.type === "gestureend") {
        gestureScale = 0;
      } else if (event.type === "gesturestart") {
        gestureScale = scale;
      } else if (gestureScale && pointers.size < 2 && pinch.scale > 0) {
        const anchor = pinch.clientX || pinch.clientY ? point(pinch) : center;
        apply(gestureScale * pinch.scale, anchor);
      }
    };

    const resetGesture = () => {
      for (const id of pointers.keys()) {
        if (area.hasPointerCapture(id)) area.releasePointerCapture(id);
      }
      pointers.clear();
      tap = lastTap = undefined;
      gestureScale = 0;
      area.removeAttribute("data-panning");
    };

    const down = (event: PointerEvent) => {
      if (event.target === area && scale === 1 && pointers.size === 0) return;
      if (event.button !== 0 || pointers.size >= 2) return;
      // lupa na zakladnim meritku nepotrebuje drzet mys mimo nahled
      if (scale > 1 || event.pointerType !== "mouse") {
        area.setPointerCapture(event.pointerId);
        if (scale > 1) area.setAttribute("data-panning", "");
      }
      const position = point(event);
      pointers.set(event.pointerId, position);
      tap = pointers.size === 1 ? position : undefined;
      if (pointers.size > 1) lastTap = undefined;
    };

    const move = (event: PointerEvent) => {
      const before = pointers.get(event.pointerId);
      if (!before) return;
      if (event.pointerType === "mouse" && !(event.buttons & 1)) return resetGesture();
      const after = point(event);
      if (tap && distance(tap, after) > 5) tap = undefined;
      pointers.set(event.pointerId, after);
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (!other) {
        if (scale > 1) apply(scale, before, after);
        return;
      }
      const midpoint = (p: Point) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
      const length = Math.max(1, distance(other, before));
      apply((scale * distance(other, after)) / length, midpoint(before), midpoint(after));
    };

    const up = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      if (!pointers.size) area.removeAttribute("data-panning");
      if (tap && event.type === "pointerup" && distance(tap, point(event)) <= 5) {
        if (event.pointerType === "mouse" && scale === 1) {
          apply(2, tap, tap, true);
          lastTap = undefined;
          tap = undefined;
          return;
        }
        if (lastTap && event.timeStamp - lastTap.at < 350 && distance(lastTap.point, tap) < 24) {
          apply(scale > 1 ? 1 : 2, tap, tap, true);
          lastTap = undefined;
        } else {
          lastTap = { at: event.timeStamp, point: tap };
        }
      }
      tap = undefined;
    };

    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      switch (event.key) {
        case "+":
        case "=":
          change.current(1);
          break;
        case "-":
          change.current(-1);
          break;
        case "0":
          change.current(0);
          break;
        default: {
          if (scale === 1) return;
          const x = event.key === "ArrowLeft" ? 1 : event.key === "ArrowRight" ? -1 : 0;
          const y = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
          if (!x && !y) return;
          apply(scale, center, { x: (x * area.clientWidth) / 5, y: (y * area.clientHeight) / 5 });
        }
      }
      event.preventDefault();
      event.stopPropagation();
    };

    const controller = new AbortController();
    const { signal } = controller;
    area.addEventListener("wheel", wheel, { passive: false, signal });
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
      area.addEventListener(type, gesture, { passive: false, signal });
    }
    area.addEventListener("pointerdown", down, { signal });
    area.addEventListener("pointermove", move, { signal });
    area.addEventListener(
      "pointerleave",
      (event) => {
        if (!area.hasPointerCapture(event.pointerId)) up(event);
      },
      { signal },
    );
    window.addEventListener("blur", resetGesture, { signal });
    window.addEventListener("pagehide", resetGesture, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) resetGesture();
      },
      { signal },
    );
    dialog.addEventListener("close", resetGesture, { signal });
    area.addEventListener("pointerup", up, { signal });
    area.addEventListener("pointercancel", up, { signal });
    area.addEventListener("lostpointercapture", up, { signal });
    dialog.addEventListener("keydown", key, { signal });
    return () => {
      controller.abort();
      resetGesture();
      resize.disconnect();
      motion?.cancel();
      media.style.transform = "";
      area.classList.remove("media-zoomed");
      area.toggleAttribute("data-viewer-space", true);
      change.current = () => {};
    };
  }, [ready]);
  return {
    stage,
    percent: ready ? percent : 100,
    maxPercent: maxZoom * 100,
    change: (direction: number) => change.current(direction),
  };
}
