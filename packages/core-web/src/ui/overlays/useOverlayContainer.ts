import { useSyncExternalStore } from "react";

// modalni dialog i cela obrazovka prekryji portaly vlozene primo do body
const dialogs = new Set<HTMLDialogElement>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function registerDialog(dialog: HTMLDialogElement) {
  dialogs.add(dialog);
  notify();
  return () => {
    dialogs.delete(dialog);
    notify();
  };
}

function subscribe(update: () => void) {
  listeners.add(update);
  document.addEventListener("fullscreenchange", update);
  return () => {
    listeners.delete(update);
    document.removeEventListener("fullscreenchange", update);
  };
}

function activeContainer() {
  const fullscreen = document.fullscreenElement;
  const dialog = Array.from(dialogs).at(-1);
  if (!(fullscreen instanceof HTMLElement)) return dialog;
  return dialog && !dialog.contains(fullscreen) ? dialog : fullscreen;
}

export function useOverlayContainer() {
  return useSyncExternalStore(subscribe, activeContainer, () => undefined);
}
