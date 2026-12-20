import { useEffect, useEffectEvent, useRef } from "react";

export function canPrefetch() {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  return navigator.onLine && !connection?.saveData && !document.hidden;
}

const visibleIntent = "bod:visible-link";

// na dotykove obrazovce pripravime jen hlavni odkaz, u ktereho se uzivatel zastavi
export function useTouchIntent(href?: string) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const link = ref.current;
    if (!link || !href || !window.matchMedia?.("(hover: none)")?.matches || !canPrefetch()) return;
    if (typeof IntersectionObserver === "undefined") return;
    let timer: number | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        window.clearTimeout(timer);
        if (!entry?.isIntersecting || entry.intersectionRatio < 0.75) return;
        timer = window.setTimeout(() => {
          observer.disconnect();
          link.dispatchEvent(new Event(visibleIntent, { bubbles: true }));
        }, 350);
      },
      { threshold: 0.75 },
    );
    observer.observe(link);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [href]);
  return ref;
}

// pohyb pres nekolik odkazu nema spustit dotazy pro vsechny agendy
export function useLinkIntent(pathname: string, prepare: (params: URLSearchParams) => void) {
  const run = useEffectEvent((link: HTMLAnchorElement) => {
    if (!link.isConnected || link.origin !== location.origin || !canPrefetch()) return;
    if (link.pathname === pathname && link.href !== location.href)
      prepare(new URLSearchParams(link.search));
  });
  useEffect(() => {
    let timer: number | undefined;
    const cancel = () => window.clearTimeout(timer);
    const intent = (event: Event) => {
      const link =
        event.target instanceof Element ? event.target.closest("a[data-app-link][href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.pathname !== pathname) return;
      if (event.type === "pointerover" && "pointerType" in event && event.pointerType === "touch")
        return;
      if (
        "relatedTarget" in event &&
        event.relatedTarget instanceof Node &&
        link.contains(event.relatedTarget)
      )
        return;
      cancel();
      if (event.type === "pointerover") {
        timer = window.setTimeout(() => {
          if (link.matches(":hover")) run(link);
        }, 75);
      } else run(link);
    };
    document.addEventListener(visibleIntent, intent);
    document.addEventListener("pointerover", intent);
    document.addEventListener("pointerdown", intent);
    document.addEventListener("focusin", intent);
    return () => {
      cancel();
      document.removeEventListener(visibleIntent, intent);
      document.removeEventListener("pointerover", intent);
      document.removeEventListener("pointerdown", intent);
      document.removeEventListener("focusin", intent);
    };
  }, [pathname]);
}
