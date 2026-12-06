import { type ReactNode, useId } from "react";

export interface Choice<T extends string> {
  value: T;
  label: string;
  lang?: string;
  icon?: ReactNode;
  tone?: "danger" | "warning" | "info";
}

/** One choice, with native radio navigation and a full-size pointer target. */
export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  optionContext,
  required = false,
}: {
  label: string;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  optionContext?: string;
  required?: boolean;
}) {
  const name = useId();
  return (
    <div className="ui-choice-group" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} className="ui-choice" data-tone={option.tone} lang={option.lang}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={disabled}
            required={required}
            aria-label={optionContext ? `${option.label}: ${optionContext}` : option.label}
            onChange={() => onChange(option.value)}
          />
          <span>
            {option.icon}
            <span>{option.label}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
