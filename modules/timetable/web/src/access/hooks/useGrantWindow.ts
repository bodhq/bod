import type { ReadGrantRead } from "@bod/api-client";

import { useEffect, useState } from "react";

export function grantState(grant: ReadGrantRead, now: number) {
  if (grant.revoked_at) return "revoked";
  if (Date.parse(grant.ends_at) <= now) return "expired";
  if (Date.parse(grant.starts_at) > now) return "planned";
  return "current";
}

// platnost se muze zmenit i pri otevrenem prehledu
export function useGrantWindow(rows: ReadGrantRead[] | undefined) {
  const [now, setNow] = useState(Date.now);
  let next = Infinity;
  for (const grant of rows ?? []) {
    if (grant.revoked_at) continue;
    const start = Date.parse(grant.starts_at);
    const end = Date.parse(grant.ends_at);
    if (start > now) next = Math.min(next, start);
    else if (end > now) next = Math.min(next, end);
  }
  const maxDelay = 2 ** 31 - 1;
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const update = () => setNow(Date.now());
    const timer = window.setTimeout(update, Math.min(next + 1, now + maxDelay) - Date.now());
    window.addEventListener("focus", update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", update);
    };
  }, [next, now]);
  return now;
}
