import type { KeyboardEvent, MouseEvent } from "react";

export type MenuContext = { selection?: string; href?: string };
type Anchor = { x: number; y: number; origin?: HTMLElement; context: MenuContext };
const anchors = new WeakMap<HTMLElement, Anchor>();

export function contextAnchor(panel: HTMLElement) {
  return anchors.get(panel);
}

export function releaseContext(panel: HTMLElement) {
  const anchor = anchors.get(panel);
  anchors.delete(panel);
  return anchor?.origin;
}

type MenuEvent = MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>;

function selectedText(event: MenuEvent, target: Element) {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!range.intersectsNode(target)) return;
  if ("clientX" in event && (event.clientX || event.clientY)) {
    const hit = Array.from(range.getClientRects()).some(
      (rect) =>
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom,
    );
    if (!hit) return;
  }
  const text = selection.toString();
  return text.trim() ? text : undefined;
}

function openMenu(event: MenuEvent) {
  const { currentTarget: surface, target } = event;
  if (event.defaultPrevented || !(target instanceof Element)) return;
  const fallback = !surface.hasAttribute("data-context-surface");
  if (
    fallback
      ? target.closest("dialog, [popover]")
      : target.closest("[data-context-surface], [popover]") !== surface
  )
    return;
  if (
    target.closest(
      "input, textarea, select, [contenteditable], [role=textbox], audio, video, img:not(.ui-avatar img), [inert], :disabled",
    )
  )
    return;
  const keyboard = "key" in event;
  if (!keyboard && event.shiftKey) return;
  const link = target.closest<HTMLAnchorElement>("a[href]");
  if (link && (link.hasAttribute("download") || !["http:", "https:"].includes(link.protocol)))
    return;
  const menu = fallback
    ? surface.querySelector<HTMLElement>(":scope > [data-context-fallback]")
    : Array.from(surface.querySelectorAll<HTMLElement>("[data-context-menu]")).find(
        (item) => item.parentElement?.closest("[data-context-surface]") === surface,
      );
  if (!menu?.showPopover || (!fallback && !menu.previousElementSibling?.getClientRects().length))
    return;
  event.preventDefault();
  const pointer = !keyboard && (event.clientX !== 0 || event.clientY !== 0);
  const anchor = target.getBoundingClientRect();
  const point: Anchor = {
    x: pointer ? event.clientX : anchor.left + Math.min(anchor.width / 2, 24),
    y: pointer ? event.clientY : anchor.bottom,
    origin:
      !pointer && target instanceof HTMLElement
        ? target
        : fallback && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : undefined,
    // fokus v nabidce muze puvodni vyber zrusit
    context: { selection: selectedText(event, target), href: link?.href },
  };
  const open = () => {
    if (!surface.isConnected || !surface.contains(menu)) return;
    anchors.set(menu, point);
    if (!menu.matches(":popover-open")) menu.showPopover();
    else menu.dispatchEvent(new Event("contextanchorchange"));
  };
  // nativni popover by se pri uvolneni tlacitka ihned zavrel
  if (!keyboard && event.buttons !== 0) {
    const controller = new AbortController();
    const clear = () => controller.abort();
    const options = { capture: true, once: true, signal: controller.signal };
    window.addEventListener(
      "pointerup",
      () => {
        clear();
        open();
      },
      options,
    );
    window.addEventListener("pointercancel", clear, options);
    window.addEventListener("pointerdown", clear, options);
    window.addEventListener("keydown", clear, options);
    window.addEventListener("blur", clear, options);
  } else open();
}

export const contextFallback = {
  onContextMenu: openMenu,
  onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) openMenu(event);
  },
};

export const contextSurface = { ...contextFallback, "data-context-surface": "" };
