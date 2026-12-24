import type { ReactNode } from "react";

import { ChevronDown } from "lucide-react";
import { createContext, useEffect, useId, useRef, useState } from "react";

import { NavigationButton } from "./NavigationButton";

export const NavigationIconsOnly = createContext(false);

// pro navigaci reagujici na dostupnou sirku, pri skryti textu zachovej pristupne nazvy.
export function ResponsiveNavigation({
  children,
  label,
  current,
}: {
  children: ReactNode;
  label?: string;
  current?: string;
}) {
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const list = links.current;
    const button = toggle.current;
    if (!expanded || !list || !button) return;
    const close = () => {
      setExpanded(false);
      if (button.getClientRects().length) button.focus({ preventScroll: true });
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !button.getClientRects().length) return;
      event.stopPropagation();
      event.preventDefault();
      close();
    };
    const select = (event: MouseEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest("a,button[aria-pressed]"))
        close();
    };
    list.addEventListener("click", select);
    list.addEventListener("keydown", onEscape);
    button.addEventListener("keydown", onEscape);
    return () => {
      list.removeEventListener("click", select);
      list.removeEventListener("keydown", onEscape);
      button.removeEventListener("keydown", onEscape);
    };
  }, [expanded]);
  return (
    <div className="responsive-navigation">
      {(label || current) && (
        <NavigationButton
          className="responsive-navigation-toggle"
          ref={toggle}
          size="default"
          disclosure
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
        >
          {label && current && label !== current && <span className="sr-only">{label} </span>}
          <span className="nav-label">{current || label}</span>
          <ChevronDown size={18} aria-hidden="true" />
        </NavigationButton>
      )}
      <div id={id} ref={links} className="responsive-navigation-links">
        {children}
      </div>
    </div>
  );
}
