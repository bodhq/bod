import type { ControlLive, LiveProgress } from "@bod/api-client";

import { useEffect, useEffectEvent, useState } from "react";

// Timers belong to the current revision. Polling the same revision must not restart them.
export function useAutoRound(
  state: LiveProgress,
  enabled: boolean,
  advance: (action: ControlLive["action"]) => void,
) {
  const [remaining, setRemaining] = useState(11);
  const { session, allowed_actions: allowed } = state;
  const { status, question_closes_at: deadline, revision } = session;
  const allAnswered =
    status === "open" &&
    state.participant_count > 0 &&
    state.response_count >= state.participant_count;
  const next = allowed.includes("open")
    ? "open"
    : session.question_index + 1 === state.question_count
      ? "finish"
      : null;
  const action =
    status === "open"
      ? "close"
      : status === "closed"
        ? "reveal"
        : status === "revealed"
          ? next
          : null;
  const permitted = action && allowed.includes(action);
  const fire = useEffectEvent((step: ControlLive["action"]) => {
    if (enabled && !document.hidden && allowed.includes(step)) advance(step);
  });
  useEffect(() => {
    if (!enabled || !permitted || !action || !revision) return;
    const until = deadline ? Date.parse(deadline) - Date.now() : NaN;
    const delay =
      action === "close"
        ? allAnswered
          ? Math.min(900, until)
          : until
        : action === "reveal"
          ? 1200
          : 11000;
    if (!Number.isFinite(delay)) return;
    const timer = window.setTimeout(() => fire(action), Math.max(0, delay));
    const end = Date.now() + delay;
    const tick = () => setRemaining(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    let interval: number | undefined;
    if (status === "revealed") {
      tick();
      interval = window.setInterval(tick, 1000);
    }
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [enabled, permitted, action, revision, deadline, allAnswered, status]);
  return enabled && permitted && status === "revealed" ? remaining : null;
}
