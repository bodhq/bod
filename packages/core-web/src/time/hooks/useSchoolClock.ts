import { useEffect, useState } from "react";

import { localInstant, today } from "../school";

// skolni cas obnovujeme i po navratu do zalozky; pracovni prubeh muze zadat kratsi interval
export function useSchoolClock(refreshInterval = 15000) {
  const [instant, setInstant] = useState<number | null>(null);
  useEffect(() => {
    const refresh = () => setInstant(Date.now());
    refresh();
    const timer = window.setInterval(refresh, Math.max(1000, refreshInterval));
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refreshInterval]);
  const local = instant == null ? null : localInstant(new Date(instant).toISOString());
  return local ? { day: local.slice(0, 10), time: local.slice(11, 16), now: instant } : null;
}

/** Current date is usable during rendering; the live instant starts after hydration. */
export function useSchoolDay() {
  const clock = useSchoolClock();
  return { day: clock?.day ?? today(), now: clock?.now ?? null };
}
