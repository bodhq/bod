import type { ReactNode, RefObject } from "react";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { cn } from "../../utils";
import { PanelContent } from "../layout/Panel";

interface TriggerProps {
  ref: RefObject<HTMLButtonElement | null>;
  popoverTarget: string;
  "aria-expanded": boolean;
  "aria-controls": string;
}

export function Popover({
  label,
  trigger,
  children,
  className,
}: {
  label: string;
  trigger: (props: TriggerProps) => ReactNode;
  children: (close: () => void) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const position = useCallback(() => {
    if (!button.current || !panel.current) return;
    const anchor = button.current.getBoundingClientRect();
    const popup = panel.current.getBoundingClientRect();
    const gap = 8;
    panel.current.style.left = `${Math.max(12, Math.min(anchor.left, innerWidth - popup.width - 12))}px`;
    panel.current.style.top = `${Math.max(12, anchor.bottom + gap + popup.height <= innerHeight - 12 ? anchor.bottom + gap : anchor.top - popup.height - gap)}px`;
  }, []);
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", position, true);
    };
  }, [open, position]);
  return (
    <>
      {trigger({ ref: button, popoverTarget: id, "aria-expanded": open, "aria-controls": id })}
      <section
        ref={panel}
        id={id}
        popover="auto"
        aria-label={label}
        className={cn("ui-panel ui-popover", className)}
        onBeforeToggle={(event) => {
          if (event.newState === "open") panel.current?.removeAttribute("data-positioned");
        }}
        onToggle={(event) => {
          const nextOpen = event.newState === "open";
          setOpen(nextOpen);
          if (nextOpen) {
            position();
            panel.current?.setAttribute("data-positioned", "true");
            panel.current
              ?.querySelector<HTMLElement>("a[href], button, input")
              ?.focus({ preventScroll: true });
          } else if (panel.current?.contains(document.activeElement)) {
            button.current?.focus();
          }
        }}
      >
        <PanelContent>{children(() => panel.current?.hidePopover())}</PanelContent>
      </section>
    </>
  );
}
