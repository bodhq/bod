import { type RefObject, useLayoutEffect, useRef } from "react";

// pri zmene rozlozeni muze prohlizec zrusit fokus jeste pred odebranim panelu
export function useNavigationFocus(frame: RefObject<HTMLElement | null>, mobile: boolean) {
  const previous = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const shell = frame.current;
    if (!shell) return;
    const remember = (event: FocusEvent) => {
      const item = event.target;
      previous.current =
        item instanceof HTMLElement &&
        item.matches(":focus-visible") &&
        item.closest(".app-sidebar, .mobile-shell-header")
          ? item
          : null;
    };
    const clear = () => {
      previous.current = null;
    };

    shell.addEventListener("focusin", remember);
    shell.addEventListener("pointerdown", clear, true);
    const last = previous.current;
    clear();
    if (
      last &&
      !last.getClientRects().length &&
      (document.activeElement === document.body || document.activeElement === last)
    ) {
      const selector = mobile
        ? ".mobile-shell-header > button[aria-haspopup=dialog]"
        : ":scope > .app-sidebar .sidebar-toggle";
      const next = shell.querySelector<HTMLElement>(selector);
      next?.focus({ preventScroll: true });
      if (next && document.activeElement === next) previous.current = next;
    }
    return () => {
      shell.removeEventListener("focusin", remember);
      shell.removeEventListener("pointerdown", clear, true);
    };
  }, [frame, mobile]);
}
