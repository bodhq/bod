import type { InputHTMLAttributes, ReactNode } from "react";

import { Check, Minus, X } from "lucide-react";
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
      <span className="ui-checkbox-mark" aria-hidden="true">
        {variant === "exclude" ? (
          <X className="ui-checkbox-tick" />
        ) : (
          <Check className="ui-checkbox-tick" />
        )}
        <Minus className="ui-checkbox-mixed" />
      </span>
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

// pro celou skupinu pocitej stav jen z polozek v danem rozsahu.
export function GroupCheckbox({
  some,
  checked,
  ...props
}: Omit<React.ComponentPropsWithoutRef<typeof Checkbox>, "checked" | "defaultChecked"> & {
  checked: boolean;
  some: boolean;
}) {
  return (
    <Checkbox
      {...props}
      checked={checked}
      ref={(input) => {
        if (input) input.indeterminate = some && !checked;
      }}
    />
  );
}
