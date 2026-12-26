import { type RefObject, useEffect, useEffectEvent } from "react";

// pro rozbaleny obsah v toku stranky, pro prekryv pouzij Popover nebo Dialog.
// klik mimo neprebira fokus. Escape vraci fokus na spoustec az po zavreni vnorenych nabidek.
export function useDisclosureDismiss(
  open: boolean,
  trigger: RefObject<HTMLElement | null>,
  content: () => HTMLElement | null,
  onDismiss: () => void,
) {
  const dismiss = useEffectEvent((event: KeyboardEvent | MouseEvent) => {
    const button = trigger.current;
    const target = event.target;
    if (!button?.getClientRects().length || !(target instanceof Element)) return;
    const surface = "dialog[open],:popover-open,[role=menu],[role=listbox]";
    if (target.closest(surface) && !button.closest(surface)) return;
    if (event.type === "click") {
      if (button.contains(target) || content()?.contains(target)) return;
    } else {
      if (event.defaultPrevented || document.querySelector(surface)) return;
      event.preventDefault();
      button.focus({ preventScroll: true });
    }
    onDismiss();
  });
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss(event);
    };
    const click = (event: MouseEvent) => dismiss(event);
    document.addEventListener("keydown", key);
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("click", click, true);
    };
  }, [open]);
}
