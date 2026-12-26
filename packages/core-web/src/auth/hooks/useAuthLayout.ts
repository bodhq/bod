import { useLayoutEffect, useRef } from "react";

import { usePathname } from "../../routing";

export function useAuthLayout() {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (window.scrollY) window.scrollTo({ top: 0, behavior: "instant" });
    if (previous.current === pathname) return;
    previous.current = pathname;
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return main;
}
