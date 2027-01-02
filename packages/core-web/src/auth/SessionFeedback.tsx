import { type ReactNode, useCallback, useLayoutEffect } from "react";

import { resetFeedback } from "../ui/feedback/toast/toast";
import { FeedbackScope } from "../ui/feedback/useActionFeedback";
import { useAuthStore } from "./store";

// Stare zpravy zavri pred potvrzenim nove role, ne az po prekresleni aplikace.
export function SessionFeedback({ children }: { children: ReactNode }) {
  const version = useAuthStore((state) => state.sessionVersion);
  const current = useCallback(() => version === useAuthStore.getState().sessionVersion, [version]);
  useLayoutEffect(() => {
    const unsubscribe = useAuthStore.subscribe((state, previous) => {
      if (state.sessionVersion !== previous.sessionVersion) resetFeedback();
    });
    return () => {
      unsubscribe();
      resetFeedback();
    };
  }, []);
  return <FeedbackScope.Provider value={current}>{children}</FeedbackScope.Provider>;
}
