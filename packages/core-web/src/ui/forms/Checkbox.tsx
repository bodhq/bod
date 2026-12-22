import type { InputHTMLAttributes, ReactNode } from "react";

import { forwardRef, useId } from "react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";

export const Checkbox = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label?: ReactNode }
>(function Checkbox({ title, id, label, className, tabIndex = 0, ...props }, ref) {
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
        <path className="ui-checkbox-tick" d="m6 12 4 4 8-8" />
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
