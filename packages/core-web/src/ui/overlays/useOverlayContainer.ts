import { useSyncExternalStore } from "react";

// modalni dialog i cela obrazovka prekryji portaly vlozene primo do body
const dialogs = new Set<HTMLDialogElement>();
const positions = new WeakMap<HTMLDialogElement, number>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function scrollArea(dialog: HTMLDialogElement) {
  return dialog.hasAttribute("data-scroll-all")
    ? dialog
    : (dialog.querySelector<HTMLElement>(":scope > .dialog-content") ?? dialog);
}

// WebKit může posunout rodiče už při ztrátě fokusu uvnitř showModal().
export function rememberDialogScroll() {
  const active = Array.from(dialogs).at(-1);
  if (active?.matches(":modal")) positions.set(active, scrollArea(active).scrollTop);
}

export function registerDialog(dialog: HTMLDialogElement) {
  // pri potvrzeni pozastav predchozi modalni okno bez ztraty rozepsaneho formulare
  const previous = Array.from(dialogs).at(-1);
  if (previous?.matches(":modal") && !previous.contains(dialog)) {
    if (!positions.has(previous)) positions.set(previous, scrollArea(previous).scrollTop);
    previous.close();
  }
  dialogs.add(dialog);
  notify();
  return () => {
    const active = Array.from(dialogs).at(-1) === dialog;
    dialogs.delete(dialog);
    const resume = Array.from(dialogs).at(-1);
    if (active && resume?.isConnected && !resume.open && !resume.inert) {
      // showModal při návratu zaměří první ovládací prvek a posune obsah k začátku.
      const top = positions.get(resume);
      resume.showModal();
      if (top !== undefined) {
        const area = scrollArea(resume);
        area.scrollTop = top;
        // WebKit může při obnově fokusu dodatečně vycentrovat i viditelný řádek.
        requestAnimationFrame(() => {
          if (!resume.open || !area.isConnected || area.scrollTop === top) return;
          const target = document.activeElement;
          if (!target || !area.contains(target)) return;
          const item = target.getBoundingClientRect();
          const bounds = area.getBoundingClientRect();
          const delta = area.scrollTop - top;
          if (item.top + delta >= bounds.top && item.bottom + delta <= bounds.bottom)
            area.scrollTop = top;
        });
      }
      positions.delete(resume);
    }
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
