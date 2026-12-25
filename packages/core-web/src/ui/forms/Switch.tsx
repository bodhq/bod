import * as React from "react";

import { cn } from "../../utils";

export interface SwitchProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

// pro okamzitou zmenu nastaveni s pristupnym nazvem, pro souhlas ve formulari pouzij Checkbox.
const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ className, checked, onChange, disabled, tabIndex = 0, ...props }, ref) => (
    <button
      type="button"
      tabIndex={tabIndex}
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      ref={ref}
      onClick={() => onChange(!checked)}
      className={cn("ui-switch", className)}
      {...props}
    >
      <span aria-hidden="true" />
    </button>
  ),
);

Switch.displayName = "Switch";

export { Switch };

// pro ihned ucinnou zmenu nastaveni, pro souhlas ve formulari pouzij Checkbox.
export function SwitchField({
  id: suppliedId,
  label,
  description,
  checked,
  onChange,
  disabled,
  className,
}: {
  id?: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const generatedId = React.useId();
  const id = suppliedId ?? generatedId;
  return (
    <div className={cn("switch-field", className)}>
      <div>
        <label htmlFor={id}>{label}</label>
        {description && (
          <p id={`${id}-description`} className="field-description">
            {description}
          </p>
        )}
      </div>
      <Switch
        id={id}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-describedby={description ? `${id}-description` : undefined}
      />
    </div>
  );
}
