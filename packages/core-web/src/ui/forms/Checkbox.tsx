import type { InputHTMLAttributes, ReactNode } from "react";

import { forwardRef, useId } from "react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";

// pro nezavisle potvrzeni nebo vice voleb, pro jedinou moznost ze sady pouzij ChoiceGroup.
// variantu exclude pouzij jen pro vyrazeni z vychozi skupiny, vzdy s popisem vyznamu krizku.
export const Checkbox = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
    label?: ReactNode;
    variant?: "default" | "exclude";
  }
>(function Checkbox({ variant, title, id, label, className, tabIndex = 0, ...props }, ref) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const input = (
    <span className="ui-checkbox-control">
      <Tooltip label={title}>
        <input
          {...props}
          id={inputId}
          ref={ref}
          type="checkbox"
          tabIndex={tabIndex}
          data-variant={variant}
          className={cn("ui-checkbox", className)}
        />
      </Tooltip>
      <svg
        className="ui-checkbox-mark"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="ui-checkbox-tick"
          pathLength={1}
          d={variant === "exclude" ? "M6 6l12 12M18 6 6 18" : "m6 12 4 4 8-8"}
        />
        <path className="ui-checkbox-mixed" d="M6 12h12" />
      </svg>
    </span>
  );
  return label ? (
    <label htmlFor={inputId} className="checkbox-field">
      {input}
      <span>{label}</span>
    </label>
  ) : (
    input
  );
});
