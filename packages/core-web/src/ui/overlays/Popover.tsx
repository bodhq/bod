import type { ReactNode, RefObject } from "react";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { cn } from "../../utils";
import { PanelContent } from "../layout/Panel";
import { contextAnchor, type MenuContext, releaseContext } from "./context-menu";
import { firstControl } from "./focus";
import { useOverlayPresence } from "./useOverlayPresence";

interface TriggerProps {
  ref: RefObject<HTMLButtonElement | null>;
  popoverTarget: string;
  "aria-expanded": boolean;
  "aria-controls": string;
}

export function Popover({
  label,
  trigger,
  triggerRef,
  children,
  className,
  size = "default",
  align = "start",
  lazy = false,
  contextual = false,
}: {
  label: string;
  trigger: ((props: TriggerProps) => ReactNode) | null;
  triggerRef?: TriggerProps["ref"];
  children: (close: () => void, context: MenuContext | null) => ReactNode;
  className?: string;
  size?: "default" | "compact" | "detail" | "profile";
  align?: "start" | "end";
  lazy?: boolean;
  contextual?: boolean;
}) {
  const id = useId();
  const localButton = useRef<HTMLButtonElement>(null);
  const button = triggerRef ?? localButton;
  const panel = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | undefined>(undefined);
  const [context, setContext] = useState<MenuContext | null>(null);
  const open = context !== null;
  const present = useOverlayPresence(panel, context);
  const position = useCallback(() => {
    const popup = panel.current;
    const target = button.current;
    if (!popup?.matches(":popover-open")) return;
    const point = contextAnchor(popup);
    const anchor = point ? new DOMRect(point.x, point.y) : target?.getBoundingClientRect();
    if (!anchor || (target && !target.getClientRects().length)) {
      popup.hidePopover();
      return;
    }
    popup.toggleAttribute("data-context-open", !!point);
    const viewport = window.visualViewport;
    const style = getComputedStyle(popup);
    const gap = point ? 0 : Number.parseFloat(style.getPropertyValue("--bod-space-2")) || 8;
    const inset = Number.parseFloat(style.getPropertyValue("--bod-space-3")) || 12;
    const top = (viewport?.offsetTop ?? 0) + inset;
    const bottom = top + (viewport?.height ?? innerHeight) - inset * 2;
    const start = (viewport?.offsetLeft ?? 0) + inset;
    const right = start + (viewport?.width ?? innerWidth) - inset * 2;
    popup.style.setProperty("--popup-available", `${Math.max(0, bottom - top)}px`);
    const below = bottom - anchor.bottom - gap;
    const above = anchor.top - top - gap;
    popup.style.setProperty("--popup-side-space", `${Math.max(0, above, below)}px`);
    const width = popup.offsetWidth;
    const height = popup.offsetHeight;
    const toLeft = point ? anchor.left + width > right : align === "end";
    const x = Math.max(start, Math.min(toLeft ? anchor.right - width : anchor.left, right - width));
    const upwards = below < height && above > below;
    popup.dataset.side = upwards ? "top" : "bottom";
    const y = upwards ? anchor.top - height - gap : anchor.bottom + gap;
    popup.style.left = `${x}px`;
    popup.style.top = `${Math.max(top, Math.min(y, bottom - height))}px`;
    popup.style.setProperty(
      "--popup-origin",
      `${Math.max(0, Math.min(width, anchor.left + anchor.width / 2 - x))}px ${upwards ? "bottom" : "top"}`,
    );
  }, [align, button]);
  useLayoutEffect(() => {
    if (!context || !panel.current) return;
    const popup = panel.current;
    const update = () => setContext(contextAnchor(popup)?.context ?? {});
    position();
    popup.setAttribute("data-positioned", "true");
    firstControl(popup)?.focus({ preventScroll: true });
    popup.addEventListener("contextanchorchange", update);
    const observer = new ResizeObserver(position);
    observer.observe(panel.current);
    if (button.current) observer.observe(button.current);
    return () => {
      popup.removeEventListener("contextanchorchange", update);
      observer.disconnect();
    };
  }, [button, context, position]);
  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    let frame = 0;
    const schedule = (event: Event) => {
      if (frame || (event.target instanceof Node && panel.current?.contains(event.target))) return;
      if (panel.current && contextAnchor(panel.current) && event.type === "scroll") {
        panel.current.hidePopover();
        return;
      }
      frame = requestAnimationFrame(() => {
        frame = 0;
        position();
      });
    };
    window.addEventListener("resize", schedule);
    document.addEventListener("scroll", schedule, true);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", schedule, true);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
    };
  }, [open, position]);
  return (
    <>
      {trigger?.({ ref: button, popoverTarget: id, "aria-expanded": open, "aria-controls": id })}
      <section
        ref={panel}
        id={id}
        popover="auto"
        data-context-menu={contextual && trigger ? "" : undefined}
        data-context-fallback={contextual && !trigger ? "" : undefined}
        data-size={size}
        aria-label={label}
        className={cn("ui-panel ui-popover", className)}
        onBeforeToggle={(event) => {
          if (event.newState === "closed") {
            returnFocus.current = releaseContext(event.currentTarget);
          } else if (!open) {
            event.currentTarget.removeAttribute("data-positioned");
          }
        }}
        onToggle={(event) => {
          const nextOpen = event.newState === "open";
          const origin = returnFocus.current;
          returnFocus.current = undefined;
          setContext(nextOpen ? (contextAnchor(event.currentTarget)?.context ?? {}) : null);
          if (
            !nextOpen &&
            (panel.current?.contains(document.activeElement) ||
              document.activeElement === document.body)
          ) {
            (origin?.isConnected ? origin : button.current)?.focus({ preventScroll: true });
          }
        }}
      >
        <PanelContent>
          {(!lazy || present) && children(() => panel.current?.hidePopover(), present)}
        </PanelContent>
      </section>
    </>
  );
}
