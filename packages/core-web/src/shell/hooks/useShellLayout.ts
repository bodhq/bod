import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { useAppearanceStore } from "../../appearance/preferences";
import { resetPageScroll } from "../../ui/layout/page-scroll";
import { drawerTracks, type PanelTrack, usePanelMotion } from "../../ui/panel-motion";
import { useNavigationFocus } from "./useNavigationFocus";
import { useSidebarMotion } from "./useSidebarMotion";

function navigationMotion(shell: HTMLElement): PanelTrack[] {
  const panel = shell.querySelector(":scope > .mobile-navigation");
  const content = shell.querySelector(":scope > .app-shell-content");
  const shade = shell.querySelector(":scope > .ui-drawer-shade");
  return panel && content && shade ? drawerTracks(panel, content, shade, "left") : [];
}

const phone = "(width < 768px)";
const narrow = "(width < 1024px)";

function listen(onChange: () => void) {
  const media = [window.matchMedia(phone), window.matchMedia(narrow)];
  for (const query of media) query.addEventListener("change", onChange);
  return () => {
    for (const query of media) query.removeEventListener("change", onChange);
  };
}

function screenSize() {
  if (window.matchMedia(phone).matches) return "phone";
  return window.matchMedia(narrow).matches ? "tablet" : "desktop";
}

export function useShellLayout(pathname: string) {
  const screen = useSyncExternalStore(listen, screenSize, () => "desktop" as const);
  const preference = useAppearanceStore((state) => state.sidebarCollapsed);
  const setCollapsed = useAppearanceStore((state) => state.setSidebarCollapsed);
  const collapsed = screen === "tablet" || preference;
  const [drawer, setDrawer] = useState(false);
  const open = useCallback(() => setDrawer(true), []);
  const close = useCallback(() => setDrawer(false), []);
  const frame = useSidebarMotion(collapsed, screen === "desktop");
  usePanelMotion(frame, drawer, navigationMotion);
  useNavigationFocus(frame, screen === "phone");
  const toggle = useCallback(() => setCollapsed(!preference), [preference, setCollapsed]);

  useLayoutEffect(() => {
    if (!drawer) return;
    if (screen === "desktop") {
      close();
      return;
    }
    const reveal = requestAnimationFrame(() => {
      const panel = frame.current?.querySelector<HTMLElement>(
        ".mobile-navigation[open] .app-sidebar",
      );
      const active = panel?.querySelector('.nav-link[aria-current="page"]');
      const footer = panel?.querySelector(".sidebar-bottom");
      if (!panel || !active || !footer) return;
      const bottom = Math.min(
        panel.getBoundingClientRect().bottom,
        footer.getBoundingClientRect().top,
      );
      const overlap = active.getBoundingClientRect().bottom - bottom;
      if (overlap > 0)
        panel.scrollTop += overlap + 2 * Number.parseFloat(getComputedStyle(footer).paddingTop);
    });
    return () => cancelAnimationFrame(reveal);
  }, [drawer, screen, close, frame]);
  const lastRoute = useRef(pathname);
  useLayoutEffect(() => {
    if (lastRoute.current === pathname) return;
    lastRoute.current = pathname;
    close();
    const main = document.getElementById("main-content");
    resetPageScroll(main);
  }, [pathname, close]);

  return { frame, screen, collapsed, drawer, open, close, toggle };
}
