import { type ReactNode, useId, useLayoutEffect, useRef } from "react";

import { cn } from "../../utils";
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
  options,
  value,
  onChange,
  disabled = false,
  optionContext,
  required = false,
  layout = "wrap",
  stretch = true,
  className,
}: {
  label: string;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  optionContext?: string;
  required?: boolean;
  layout?: "wrap" | "scroll" | "list" | "grid" | "cards";
  stretch?: boolean;
  className?: string;
}) {
  const name = useId();
  const tabValue = options.some((option) => option.value === value) ? value : options[0]?.value;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group || layout !== "scroll") return;
    let active = true;
    const reveal = () => {
      if (!active) return;
      const selected = Array.from(group.querySelectorAll<HTMLInputElement>("input"))
        .find((input) => input.value === value)
        ?.closest("label");
      if (!selected) return;
      const start =
        selected.getBoundingClientRect().left -
        group.getBoundingClientRect().left +
        group.scrollLeft;
      const end = start + selected.getBoundingClientRect().width;
      if (start < group.scrollLeft) group.scrollTo({ left: start, behavior: "auto" });
      else if (end > group.scrollLeft + group.clientWidth)
        group.scrollTo({ left: end - group.clientWidth, behavior: "auto" });
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(group);
    void document.fonts.ready.then(reveal);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [layout, value]);
  return (
    <div
      ref={ref}
      className={cn("ui-choice-group", className)}
      data-layout={layout}
      data-stretch={stretch}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className="ui-choice"
          data-tone={option.tone}
          lang={option.lang}
          title={option.content ? option.label : undefined}
        >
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
      ))}
    </div>
  );
}
