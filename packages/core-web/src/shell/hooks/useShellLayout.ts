import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { useAppearanceStore } from "../../appearance/preferences";
import { resetPageScroll } from "../../ui/layout/page-scroll";
import { playContentMotion } from "../../ui/motion";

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
  const toggle = useCallback(() => setCollapsed(!preference), [preference, setCollapsed]);

  useLayoutEffect(() => {
    const position = pagePosition.current;
    if (!position) return;
    if (drawer) {
      if (position.screen !== screen) close();
      else if (screen === "phone" && window.scrollY)
        window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    pagePosition.current = null;
    if (
      position.screen === "phone" &&
      position.path === pathname &&
      window.scrollY !== position.top
    )
      window.scrollTo({ top: position.top, behavior: "instant" });
  }, [drawer, pathname, screen, close]);
  const lastRoute = useRef(pathname);
  useLayoutEffect(() => {
    if (lastRoute.current === pathname) return;
    lastRoute.current = pathname;
    close();
    const main = document.getElementById("main-content");
    resetPageScroll(main);
    if (main) return playContentMotion(main);
  }, [pathname, close]);

  return { screen, collapsed, drawer, open, close, toggle };
}
