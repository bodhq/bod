import { useEffect, useMemo, useState } from "react";

export function useLiveClock(deadline: string | null) {
  const end = deadline ? Date.parse(deadline) : 0;
  const duration = useMemo(() => Math.max(1, Math.ceil((end - Date.now()) / 1000)), [end]);
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!end) return;
    let timer: number;
    function tick() {
      clearTimeout(timer);
      if (document.hidden) return;
      const current = Date.now();
      setNow(current);
      if (end > current) timer = window.setTimeout(tick, (end - current) % 1000 || 1000);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [end]);
  const remaining = end ? Math.max(0, Math.ceil((end - Date.now()) / 1000)) : 0;
  return { remaining, duration };
}
