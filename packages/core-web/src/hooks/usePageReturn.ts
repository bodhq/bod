import { useEffect, useEffectEvent } from "react";

// Obnova z historie muze vratit celou stranku bez noveho pripojeni komponent.
export function usePageReturn(enabled: boolean, onReturn: () => void) {
  const refresh = useEffectEvent(onReturn);
  useEffect(() => {
    if (!enabled) return;
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) visible();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", restore);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pageshow", restore);
    };
  }, [enabled]);
}
