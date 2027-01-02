import type { ReactNode, RefObject } from "react";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { cn } from "../../utils";
import { PanelContent } from "../layout/Panel";
import { observeViewport } from "../layout/viewport";
import { revealItem } from "../navigation/reveal";
import { observeScrollEdges } from "../navigation/scroll-edges";
import { contextAnchor, type MenuContext, releaseContext } from "./context-menu";
import { firstControl } from "./focus";
import { popupGeometry } from "./popup-geometry";
import { observeSurfaceHeight } from "./surface-height";
import { useOverlayPresence } from "./useOverlayPresence";

interface TriggerProps {
  ref: RefObject<HTMLButtonElement | null>;
  popoverTarget: string;
  "aria-expanded": boolean;
  "aria-controls": string;
}

// pro kratky obsah u spoustece, pro potvrzeni se zachycenim fokusu pouzij Dialog.
export function Popover({
  label,
  trigger,
  triggerRef,
  children,
  className,
  size = "default",
  align = "start",
  preferMoreSpace = false,
  lazy = false,
  contextual = false,
}: {
  label: string;
  trigger: ((props: TriggerProps) => ReactNode) | null;
  triggerRef?: TriggerProps["ref"];
  children: (close: () => void, context: MenuContext | null) => ReactNode;
  className?: string;
  size?: "default" | "compact" | "detail" | "profile";
  align?: "start" | "center" | "end";
  preferMoreSpace?: boolean;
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
    const { collisionPadding: edge, sideOffset } = popupGeometry(getComputedStyle(popup));
    const gap = point ? 0 : sideOffset;
    const x0 = viewport?.offsetLeft ?? 0;
    const y0 = viewport?.offsetTop ?? 0;
    const top = y0 + edge.top;
    const bottom = y0 + (viewport?.height ?? innerHeight) - edge.bottom;
    const start = x0 + edge.left;
    const right = x0 + (viewport?.width ?? innerWidth) - edge.right;
    popup.style.setProperty("--popup-width", `${Math.max(0, right - start)}px`);

    const below = bottom - anchor.bottom - gap;
    const above = anchor.top - top - gap;
    // delsi seznam roluje na volne strane, aby nezakryl spoustec
    const detail = size === "detail";
    // Dokud se spouštěč nepohne, změna délky výsledků nemění stranu nabídky.
    const side = popup.dataset.side;
    const space = side === "top" ? above : below;
    const keepSide =
      !detail &&
      (side === "top" || side === "bottom") &&
      space >= Math.min(160, Math.max(above, below));
    const available = Math.max(
      0,
      detail ? bottom - top : Math.min(bottom - top, keepSide ? space : Math.max(above, below)),
    );
    popup.style.setProperty("--popup-available", `${available}px`);
    const width = popup.offsetWidth;
    const height = popup.offsetHeight;
    // detail drzi u bunky staly horni okraj i po nacteni zapisu z tridnice
    if (detail && (anchor.right + gap + width <= right || anchor.left - gap - width >= start)) {
      const after = anchor.right + gap + width <= right;
      const y = Math.max(top, Math.min(anchor.top, bottom - height));
      // po zmene sirky muze byt puvodni bunka mimo viditelnou cast mrizky
      const x = after ? anchor.right + gap : anchor.left - gap - width;
      popup.style.left = `${Math.max(start, Math.min(x, right - width))}px`;
      popup.style.top = `${y}px`;
      popup.style.bottom = "auto";
      popup.dataset.side = after ? "right" : "left";
      popup.style.setProperty(
        "--transform-origin",
        `${after ? "0%" : "100%"} ${Math.max(0, anchor.top - y)}px`,
      );
      return;
    }
    const toLeft = point ? anchor.left + width > right : align === "end";
    const left =
      !point && align === "center"
        ? anchor.left + (anchor.width - width) / 2
        : toLeft
          ? anchor.right - width
          : anchor.left;
    const x = Math.max(start, Math.min(left, right - width));
    const upwards = keepSide
      ? side === "top"
      : (preferMoreSpace || below < height) && above > below;
    // po zarovnani k okraji zustane pocatek pohybu u spoustece
    const center = anchor.left + anchor.width / 2 - x;
    const origin =
      point || x !== left || align === "center"
        ? Math.max(0, Math.min(width, center))
        : toLeft
          ? width
          : 0;
    const edgeY = upwards ? `calc(100% + ${gap}px)` : `-${gap}px`;
    popup.style.setProperty("--transform-origin", `${origin}px ${edgeY}`);
    popup.dataset.side = upwards ? "top" : "bottom";
    const y = upwards ? anchor.top - height - gap : anchor.bottom + gap;
    popup.style.left = `${x}px`;
    // pri rozbalovani nahoru zustane spodni hrana na miste i mezi snimky
    const fromBottom = upwards && above >= height && anchor.top - gap <= bottom;
    popup.style.bottom = fromBottom ? `calc(100% - ${anchor.top - gap}px)` : "auto";
    popup.style.top = fromBottom ? "auto" : `${Math.max(top, Math.min(y, bottom - height))}px`;
  }, [align, button, preferMoreSpace, size]);
  useLayoutEffect(() => {
    if (!context || !panel.current) return;
    const popup = panel.current;
    const stopEdges = observeScrollEdges(popup);
    const update = () => setContext(contextAnchor(popup)?.context ?? {});
    position();
    popup.setAttribute("data-positioned", "true");
    const stopHeight = observeSurfaceHeight(popup);
    const initial = firstControl(popup);
    initial?.focus({ preventScroll: true });
    revealItem(popup, initial ?? null, "vertical");
    popup.addEventListener("contextanchorchange", update);
    return () => {
      stopHeight();
      stopEdges?.();
      popup.removeEventListener("contextanchorchange", update);
    };
  }, [context, position]);
  useEffect(() => {
    if (!open) return;
    return observeViewport(
      position,
      (event) => {
        const popup = panel.current;
        if (!popup || (event.target instanceof Node && popup.contains(event.target))) return false;
        if (!contextAnchor(popup)) return true;
        popup.hidePopover();
        return false;
      },
      [panel.current, button.current],
    );
  }, [button, open, position]);
  return (
    <>
      {trigger?.({ ref: button, popoverTarget: id, "aria-expanded": open, "aria-controls": id })}
      <section
        ref={panel}
        id={id}
        popover="auto"
        data-present={present ? "" : undefined}
        inert={!open && !!present}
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
            delete event.currentTarget.dataset.side;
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
