import { useEffect } from "react";

export function usePointerFocus() {
  useEffect(() => {
    const root = document.documentElement;
    // po zavreni nabidky muze safari vratit fokus i s rameckem pro klavesnici
    function pointer(event: PointerEvent) {
      if (event.isPrimary) root.toggleAttribute("data-pointer-focus", true);
    }
    function keyboard(event: KeyboardEvent) {
      if (
        event.isComposing ||
        event.key === "Unidentified" ||
        ["Shift", "Control", "Alt", "Meta"].includes(event.key)
      )
        return;
      // psani a uprava textu nemeni zpusob navigace, Tab i zkratky jej obnovi
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.matches("textarea, input.ui-control")) &&
        (event.key.length === 1 || ["Backspace", "Delete"].includes(event.key)) &&
        (!(event.ctrlKey || event.metaKey) ||
          ["a", "c", "v", "x", "y", "z"].includes(event.key.toLowerCase()))
      )
        return;
      root.removeAttribute("data-pointer-focus");
    }
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
      root.removeAttribute("data-pointer-focus");
    };
  }, []);
}
