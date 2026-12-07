import type { InputHTMLAttributes, ReactNode } from "react";

import { forwardRef, useId } from "react";

import { cn } from "../../utils";

export const Checkbox = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label?: ReactNode }
>(function Checkbox({ id, label, className, tabIndex = 0, ...props }, ref) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const input = (
    <input
      {...props}
      id={inputId}
      ref={ref}
      type="checkbox"
      tabIndex={tabIndex}
      className={cn("ui-checkbox", className)}
    />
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
