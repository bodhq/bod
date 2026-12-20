import type { TouchEvent } from "react";

import { useRef } from "react";

const threshold = 62;
type Swipe = { x: number; y: number; horizontal: boolean; ready: boolean };

export function useSwipeReply(reply?: () => void) {
  const swipe = useRef<Swipe | null>(null);
  function reset(node: HTMLElement) {
    swipe.current = null;
    delete node.dataset.swipe;
    node.style.removeProperty("--reply-offset");
  }
  if (!reply) return {};
  return {
    onTouchStart(event: TouchEvent<HTMLElement>) {
      reset(event.currentTarget);
      const touch = event.touches[0];
      if (
        !touch ||
        touch.clientX < 28 ||
        event.touches.length !== 1 ||
        !(event.target instanceof Element) ||
        event.target.closest(
          "button,a,input,textarea,video,audio,[role=button], [contenteditable]",
        ) ||
        window.getSelection()?.isCollapsed === false
      )
        return;
      swipe.current = { x: touch.clientX, y: touch.clientY, horizontal: false, ready: false };
    },
    onTouchMove(event: TouchEvent<HTMLElement>) {
      const current = swipe.current;
      if (!current) return;
      const touch = event.touches[0];
      const node = event.currentTarget;
      if (!touch || event.touches.length !== 1 || window.getSelection()?.isCollapsed === false)
        return reset(node);
      const dx = touch.clientX - current.x;
      const dy = Math.abs(touch.clientY - current.y);
      if (!current.horizontal) {
        if (Math.max(Math.abs(dx), dy) < 10) return;
        if (dx < dy * 1.6 || dx <= 0) return reset(node);
        current.horizontal = true;
      }
      if (dy > 44) return reset(node);
      current.ready = dx >= threshold;
      node.dataset.swipe = current.ready ? "ready" : "moving";
      node.style.setProperty("--reply-offset", `${Math.min(48, Math.max(0, dx) * 0.68)}px`);
    },
    onTouchCancel(event: TouchEvent<HTMLElement>) {
      reset(event.currentTarget);
    },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const ready = swipe.current?.ready;
      reset(event.currentTarget);
      if (ready && !event.touches.length && !event.defaultPrevented) reply();
    },
  };
}
