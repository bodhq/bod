import { playMotion } from "@bod/core";
import { type RefObject, useLayoutEffect, useRef } from "react";

// potvrzeni ze serveru vymeni uzel bubliny. pokracujeme ve stejnem pohybu bez druheho startu.
export function useDeliveryMotion(
  stream: RefObject<HTMLElement | null>,
  command: string | undefined,
  lastOwn: string | undefined,
  active: boolean,
) {
  const previous = useRef(command);
  const flight = useRef<{ animation: Animation; before?: string } | null>(null);
  useLayoutEffect(() => {
    const starting = command && command !== previous.current;
    previous.current = command;
    const element = stream.current;
    if (!active || !element || starting) {
      flight.current?.animation.cancel();
      flight.current = null;
    }
    if (!active || !element) return;
    if (starting) {
      const bubble = element.querySelector<HTMLElement>(
        ".communication-pending .ui-message-bubble",
      );
      if (!bubble) return;
      const animation = playMotion(
        bubble,
        [
          { opacity: 0.35, translate: "0 var(--bod-space-4)", scale: "0.96" },
          { opacity: 1, translate: "0 0", scale: "1" },
        ],
        "surface",
        "settle",
      );
      if (!animation) return;
      flight.current = { animation, before: lastOwn };
      const clear = () => {
        if (flight.current?.animation === animation) flight.current = null;
      };
      void animation.finished.then(clear, clear);
      return;
    }
    const current = flight.current;
    if (command || !current || !lastOwn || current.before === lastOwn) return;
    const bubble = element.querySelector<HTMLElement>(
      `[data-message="${CSS.escape(lastOwn)}"] .ui-message-bubble`,
    );
    const effect = current.animation.effect;
    if (bubble && effect instanceof KeyframeEffect) effect.target = bubble;
    flight.current = null;
  }, [stream, command, lastOwn, active]);
}
