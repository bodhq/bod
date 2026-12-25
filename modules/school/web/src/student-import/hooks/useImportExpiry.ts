import { useEffect, useState } from "react";

type Preview = { status?: string; expires_at: string };

// pro cely seznam staci jediny casovac do nejblizsiho vyprseni
export function useImportExpiry(plans: readonly Preview[]) {
  const [now, setNow] = useState(Date.now);
  let nearest = Infinity;
  for (const plan of plans) {
    if (plan.status && plan.status !== "preview") continue;
    const end = Date.parse(plan.expires_at);
    if (end > now && end < nearest) nearest = end;
  }

  useEffect(() => {
    if (!Number.isFinite(nearest)) return;
    const tick = () => setNow(Date.now());
    const timer = setTimeout(tick, Math.max(0, nearest - Date.now() + 1));
    window.addEventListener("focus", tick);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", tick);
    };
  }, [nearest]);

  return (plan: Preview) => plan.status === "expired" || !(Date.parse(plan.expires_at) > now);
}
