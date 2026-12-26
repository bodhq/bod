import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { useAppearanceStore } from "../../appearance/preferences";
import { resetPageScroll } from "../../ui/layout/page-scroll";
import { useNavigationFocus } from "./useNavigationFocus";
import { useSidebarMotion } from "./useSidebarMotion";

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
  const pagePosition = useRef<{ path: string; top: number; screen: typeof screen } | null>(null);
  const open = useCallback(() => {
    pagePosition.current = { path: pathname, top: window.scrollY, screen };
    setDrawer(true);
  }, [screen, pathname]);
  const close = useCallback(() => setDrawer(false), []);
  const frame = useSidebarMotion(collapsed, screen === "desktop");
  useNavigationFocus(frame, screen === "phone");
  const toggle = useCallback(() => setCollapsed(!preference), [preference, setCollapsed]);

  useLayoutEffect(() => {
    const position = pagePosition.current;
    if (!position) return;
    if (drawer) {
      if (position.screen !== screen) close();
      else if (screen === "phone") {
        if (window.scrollY) window.scrollTo({ top: 0, behavior: "instant" });
        // po otevreni nechame aktivni odkaz nad panelem uctu
        const reveal = requestAnimationFrame(() => {
          const panel = frame.current?.querySelector<HTMLElement>(
            ".mobile-navigation[open] .app-sidebar",
          );
          const active = panel?.querySelector('.nav-link[aria-current="page"]');
          const footer = panel?.querySelector(".sidebar-bottom");
          if (!panel || !active || !footer) return;
          const overlap =
            active.getBoundingClientRect().bottom - footer.getBoundingClientRect().top;
          if (overlap <= 0) return;
          const scroller = getComputedStyle(panel).overflowY === "visible" ? window : panel;
          scroller.scrollBy({
            top: overlap + 2 * Number.parseFloat(getComputedStyle(footer).paddingTop),
            behavior: "instant",
          });
        });
        return () => cancelAnimationFrame(reveal);
      }
      return;
    }
    pagePosition.current = null;
    if (
      position.screen === "phone" &&
      position.path === pathname &&
      window.scrollY !== position.top
    )
      window.scrollTo({ top: position.top, behavior: "instant" });
  }, [drawer, pathname, screen, close, frame]);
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
