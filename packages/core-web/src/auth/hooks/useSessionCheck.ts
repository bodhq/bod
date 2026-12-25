import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { refreshAuthUser } from "../session";
import { useAuthStore, useAuthUser } from "../store";

type CheckState = "loading" | "ready" | "error" | "retrying";

export function useSessionCheck(scope: "public" | "protected") {
  const user = useAuthUser();
  const client = useQueryClient();
  // po presmerovani z chranene stranky uz vysledek zname
  const [check, setCheck] = useState<CheckState | "refreshing">(() => {
    if (scope === "public" && useAuthStore.getState().sessionVersion > 0) return "ready";
    return user ? "refreshing" : "loading";
  });
  const pending = useRef(false);
  useEffect(() => {
    if (scope !== "protected") return;
    const refresh = () => {
      if (document.visibilityState !== "visible" || !useAuthStore.getState().user) return;
      if (check === "refreshing") pending.current = true;
      else if (check === "ready") setCheck("refreshing");
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restore);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restore);
    };
  }, [scope, check]);

  useEffect(() => {
    if (check === "ready" && pending.current) {
      // navrat behem dotazu muze znamenat dalsi zmenu role v jine zalozce
      pending.current = false;
      if (useAuthStore.getState().user) setCheck("refreshing");
      return;
    }
    if (check === "ready" || check === "error") return;
    const controller = new AbortController();
    void refreshAuthUser(client, { signal: controller.signal })
      .then(() => {
        if (!controller.signal.aborted) setCheck("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setCheck(useAuthStore.getState().user ? "ready" : "error");
      });
    return () => controller.abort();
  }, [client, check]);

  const state: CheckState = check === "refreshing" ? "ready" : check;
  return { user, state, retry: () => setCheck("retrying") };
}
