import { useEffect } from "react";

export function useTouchFocus() {
  useEffect(() => {
    const root = document.documentElement;
    // po zavreni nabidky muze safari vratit fokus i s rameckem pro klavesnici
    function pointer(event: PointerEvent) {
      if (event.isPrimary)
        root.toggleAttribute(
          "data-touch-focus",
          event.pointerType === "touch" || event.pointerType === "pen",
        );
    }
    function keyboard(event: KeyboardEvent) {
      if (event.isComposing || event.key === "Unidentified") return;
      if (
        event.target instanceof HTMLElement &&
        event.target.matches("input, textarea, [contenteditable=true]") &&
        (event.key.length === 1 || ["Backspace", "Delete", "Enter"].includes(event.key)) &&
        !event.ctrlKey &&
        !event.metaKey
      )
        return;
      root.removeAttribute("data-touch-focus");
    }
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
      root.removeAttribute("data-touch-focus");
    };
  }, []);
}
