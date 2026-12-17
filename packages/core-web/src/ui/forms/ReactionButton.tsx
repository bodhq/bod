import type { ButtonHTMLAttributes } from "react";

import { useId, useLayoutEffect, useRef } from "react";

import { cn } from "../../utils";
import { playMotion } from "../motion";

export function ReactionButton({
  emoji,
  count,
  label,
  active = false,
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
  const icon = useRef<HTMLSpanElement>(null);
  const previous = useRef(animateOnMount ? false : active);
  const counted = count !== undefined;
  useLayoutEffect(() => {
    if (previous.current === active || !icon.current || !counted) return;
    previous.current = active;
    const animation = playMotion(
      icon.current,
      active
        ? [{ transform: "scale(1.16)", offset: 0.72 }]
        : [{ transform: "scale(0.9)", offset: 0 }],
      "control",
    );
    return () => animation?.cancel();
  }, [active, counted]);
  return (
    <button
      title={label}
      {...props}
      type="button"
      className={cn("ui-reaction-button", className)}
      aria-label={label}
      aria-pressed={active}
      aria-describedby={count === undefined ? undefined : countId}
      data-counted={counted}
    >
      <span className="ui-reaction-face">
        <span ref={icon} className="ui-reaction-emoji" aria-hidden="true">
          {emoji}
        </span>
        {count !== undefined && (
          <span id={countId} className="ui-reaction-count" aria-live="polite" aria-atomic="true">
            {count}
          </span>
        )}
      </span>
    </button>
  );
}
