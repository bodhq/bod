import type { ButtonHTMLAttributes } from "react";

import { forwardRef } from "react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";

// plocha volba pro manipulovatelne prvky platna; bez prikazove 3d mechaniky
// pro vyber objektu v seznamu, pro otevreni stranky pouzij NavigationLink.
export const SelectionButton = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-pressed"> & {
    selected: boolean;
    contentClassName?: string;
    variant?: "default" | "quiet" | "row" | "list";
  }
>(function SelectionButton(
  {
    title,
    selected,
    className,
    contentClassName,
    children,
    tabIndex = 0,
    variant = "default",
    ...props
  },
  ref,
) {
  return (
    <Tooltip label={title}>
      <button
        {...props}
        ref={ref}
        type="button"
        tabIndex={tabIndex}
        aria-pressed={selected}
        data-variant={variant}
        className={cn("ui-choice ui-selection", className)}
      >
        <span>
          <span className={cn("ui-selection-content", contentClassName)}>{children}</span>
        </span>
      </button>
    </Tooltip>
  );
});
