import type { ButtonHTMLAttributes } from "react";

import { forwardRef } from "react";

import { cn } from "../../utils";

// plocha volba pro manipulovatelne prvky platna; bez prikazove 3d mechaniky
export const SelectionButton = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-pressed"> & {
    selected: boolean;
    contentClassName?: string;
  }
>(function SelectionButton(
  { selected, className, contentClassName, children, tabIndex = 0, ...props },
  ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      tabIndex={tabIndex}
      aria-pressed={selected}
      className={cn("ui-choice ui-selection", className)}
    >
      <span>
        <span className={cn("ui-selection-content", contentClassName)}>{children}</span>
      </span>
    </button>
  );
});
