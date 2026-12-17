import { useSyncExternalStore } from "react";

const focused = () => document.hasFocus() && document.visibilityState === "visible";
const inactive = () => false;

function subscribe(refresh: () => void) {
  window.addEventListener("focus", refresh);
  window.addEventListener("blur", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.removeEventListener("focus", refresh);
    window.removeEventListener("blur", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

export function useReadingFocus() {
  return useSyncExternalStore(subscribe, focused, inactive);
}
