import { useLayoutEffect, useRef } from "react";

import { usePathname } from "../../routing";
import { playMotion } from "../../ui/motion";

export function useAuthLayout() {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const sync = useRef<(() => void) | null>(null);
  const main = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);

  // merime prirozeny obsah, animujeme pouze jeho obal. zmena vysky karty
  // tak znovu nespusti pozorovatele ani pri dotazeni prihlasovacich metod.
  useLayoutEffect(() => {
    const body = content.current;
    const panel = body?.parentElement;
    if (!body || !panel) return;
    let size = panel.getBoundingClientRect();
    let resize: Animation | undefined;
    let bodyHeight = body.getBoundingClientRect().height;
    const update = () => {
      const next = body.getBoundingClientRect();
      if (next.height === bodyHeight && panel.offsetWidth === Math.round(size.width)) return;
      bodyHeight = next.height;
      const current = resize?.playState === "running" ? panel.getBoundingClientRect() : size;
      resize?.cancel();
      size = panel.getBoundingClientRect();
      if (current.width !== size.width || Math.abs(current.height - size.height) < 1) return;
      resize = playMotion(
        panel,
        [
          { height: `${current.height}px`, overflow: "clip" },
          { height: `${size.height}px`, overflow: "clip" },
        ],
        "surface",
        "glide",
      );
    };
    sync.current = update;
    const observer = new ResizeObserver(update);
    observer.observe(body);
    return () => {
      sync.current = null;
      observer.disconnect();
      resize?.cancel();
    };
  }, []);

  useLayoutEffect(() => {
    if (window.scrollY) window.scrollTo({ top: 0, behavior: "instant" });
    if (previous.current === pathname) return;
    previous.current = pathname;
    main.current?.focus({ preventScroll: true });
    sync.current?.();
    if (!content.current) return;
    const reveal = playMotion(content.current, [{ opacity: 0 }, { opacity: 1 }], "surface");
    return () => reveal?.cancel();
  }, [pathname]);

  return { main, content };
}
