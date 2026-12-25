import { type ReactNode, useId } from "react";

import { cn } from "../../utils";
import { useActiveNavigation } from "../navigation/useActiveNavigation";
import { Tooltip } from "../overlays/Tooltip";
import { ControlCopy } from "./ControlCopy";

export interface Choice<T extends string> {
  value: T;
  label: string;
  content?: ReactNode;
  description?: ReactNode;
  lang?: string;
  icon?: ReactNode;
  tone?: "danger" | "warning" | "info" | "success";
}

// jedna volba s nativnim ovladanim radii a celou klikaci plochou
export function ChoiceGroup<T extends string>({
  label,
  showLabel = false,
  options,
  value,
  onChange,
  disabled = false,
  optionContext,
  required = false,
  variant = "default",
  layout = variant === "default" ? "wrap" : "scroll",
  stretch = true,
  className,
}: {
  label: string;
  showLabel?: boolean;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  optionContext?: string;
  required?: boolean;
  layout?: "wrap" | "scroll" | "list" | "grid" | "cards" | "swatches";
  variant?: "default" | "filter" | "categories";
  stretch?: boolean;
  className?: string;
}) {
  const name = useId();
  const categories = variant === "categories";
  const tabValue = options.some((option) => option.value === value) ? value : options[0]?.value;
  const ref = useActiveNavigation<HTMLDivElement>(
    value,
    ".ui-choice:has(> input:checked)",
    layout === "scroll"
      ? categories
        ? "tabs"
        : "nearest"
      : variant === "filter" || layout === "wrap"
        ? "selection"
        : "none",
  );
  const group = (
    <div
      ref={ref}
      className={cn("ui-choice-group", categories && "ui-option-categories", className)}
      data-layout={layout}
      data-variant={categories ? "filter" : variant}
      data-stretch={stretch}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((option) => (
        <Tooltip key={option.value} label={categories || option.content ? option.label : undefined}>
          <label className="ui-choice" data-tone={option.tone} lang={option.lang}>
            <input
              type="radio"
              tabIndex={option.value === tabValue ? 0 : -1}
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={disabled}
              required={required}
              aria-label={optionContext ? `${option.label}: ${optionContext}` : option.label}
              aria-describedby={
                option.description != null && option.content == null
                  ? `${name}-${option.value}-description`
                  : undefined
              }
              onChange={() => onChange(option.value)}
            />
            <span>
              {option.icon}
              <span className={option.content != null ? "ui-choice-content" : undefined}>
                {option.content ??
                  (option.description != null ? (
                    <ControlCopy
                      label={option.label}
                      description={option.description}
                      descriptionId={`${name}-${option.value}-description`}
                    />
                  ) : (
                    option.label
                  ))}
              </span>
            </span>
          </label>
        </Tooltip>
      ))}
    </div>
  );
  return showLabel ? (
    <fieldset className="ui-field">
      <legend>{label}</legend>
      {group}
    </fieldset>
  ) : (
    group
  );
}
