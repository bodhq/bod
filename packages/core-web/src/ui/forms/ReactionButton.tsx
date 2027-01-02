import type { ButtonHTMLAttributes } from "react";

import { useId, useLayoutEffect, useRef } from "react";

import { cn } from "../../utils";
import { motionReduced, playMotion } from "../motion";
import { Tooltip } from "../overlays/Tooltip";

// pro prepnuti konkretni reakce, pro novou volbu pouzij ReactionPicker.
export function ReactionButton({
  emoji,
  count,
  label,
  active = false,
  title,
  animateOnMount = false,
  className,
  ...props
}: Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "children" | "aria-pressed" | "aria-label"
> & {
  emoji: string;
  count?: number;
  label: string;
  active?: boolean;
  animateOnMount?: boolean;
}) {
  const countId = useId();
  const face = useRef<HTMLSpanElement>(null);
  const previous = useRef(animateOnMount ? false : active);
  const counted = count !== undefined;
  useLayoutEffect(() => {
    if (previous.current === active || !face.current || !counted) return;
    previous.current = active;
    const element = face.current;
    const frame =
      active &&
      requestAnimationFrame(() => {
        element.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: motionReduced(element.ownerDocument) ? "instant" : "smooth",
        });
      });
    const animation = playMotion(
      element,
      active
        ? [
            { transform: "translateY(0.22em) scale(0.86)", opacity: 0.6 },
            { transform: "translateY(0) scale(1.04)", opacity: 1, offset: 0.82 },
            { transform: "scale(1)" },
          ]
        : [{ transform: "scale(0.94)" }, { transform: "scale(1)" }],
      active ? "spatial" : "control",
      "enter",
    );
    return () => {
      if (frame) cancelAnimationFrame(frame);
      animation?.cancel();
    };
  }, [active, counted]);
  return (
    <Tooltip label={title ?? label}>
      <button
        {...props}
        type="button"
        className={cn("ui-reaction-button", className)}
        aria-label={label}
        aria-pressed={active}
        aria-describedby={count === undefined ? undefined : countId}
        data-counted={counted}
      >
        <span ref={face} className="ui-reaction-face">
          <span className="ui-reaction-emoji" aria-hidden="true">
            {emoji}
          </span>
          {count !== undefined && (
            <span id={countId} className="ui-reaction-count" aria-live="polite" aria-atomic="true">
              {count}
            </span>
          )}
        </span>
      </button>
    </Tooltip>
  );
}
