import { observeBarHeight, useQueryValue } from "@bod/core";
import { useEffect, useEffectEvent, useRef, useState } from "react";

export function useCanvasFullscreen(enabled: boolean) {
  const [focus, setFocus] = useQueryValue("canvasFocus");
  const active = enabled && focus === "true";
  const [panel, setPanel] = useState(true);
  // na uzke obrazovce se vedle sebe panel a rozvrh nevejdou
  const [pane, setPane] = useState<"calendar" | "work">(active ? "work" : "calendar");
  const togglePanel = () => {
    setPane(panel ? "calendar" : "work");
    setPanel(!panel);
  };
  const ownsScreen = useRef(false);
  const returning = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const exit = () => {
    setPane("calendar");
    setFocus("", {}, { replace: true });
    returning.current = true;
  };
  const enter = () => {
    setPanel(true);
    setPane("work");
    setFocus("true", {}, { replace: true });
    // prohlizec muze celou obrazovku zakazat, editor zustane pres cele okno
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      ownsScreen.current = true;
      void document.documentElement.requestFullscreen().catch(() => {
        ownsScreen.current = false;
      });
    }
  };
  const leave = useEffectEvent(exit);
  useEffect(() => {
    if (!active) {
      if (returning.current) {
        returning.current = false;
        trigger.current?.focus();
      }
      return;
    }
    const header = close.current?.closest(".ui-workspace-header");
    const editor = header?.parentElement;
    const unobserve =
      editor && header ? observeBarHeight(editor, header, "--canvas-header-height") : undefined;
    const frame = requestAnimationFrame(() => close.current?.focus());
    const changed = () => {
      if (ownsScreen.current && !document.fullscreenElement) {
        ownsScreen.current = false;
        leave();
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        (document.fullscreenElement && !ownsScreen.current) ||
        document.querySelector('dialog[open], [aria-expanded="true"][aria-haspopup]')
      )
        return;
      leave();
    };
    document.addEventListener("fullscreenchange", changed);
    window.addEventListener("keydown", onEscape);
    return () => {
      unobserve?.();
      cancelAnimationFrame(frame);
      document.removeEventListener("fullscreenchange", changed);
      window.removeEventListener("keydown", onEscape);
      if (ownsScreen.current && document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {});
      ownsScreen.current = false;
    };
  }, [active]);
  return { active, enter, exit, trigger, close, panel, togglePanel, pane, setPane };
}
