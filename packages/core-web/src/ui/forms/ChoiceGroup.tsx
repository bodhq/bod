import type { PointerEvent, Ref } from "react";

import { Check } from "lucide-react";
import { type ReactNode, useId } from "react";

import { cn } from "../../utils";
import { useActiveNavigation } from "../navigation/useActiveNavigation";
import { Tooltip } from "../overlays/Tooltip";
import { ChoiceStrip } from "./ChoiceStrip";
import { ControlCopy } from "./ControlCopy";
import { MethodContent } from "./MethodContent";

export interface Choice<T extends string> {
  value: T;
  label: string;
  content?: ReactNode;
  description?: ReactNode;
  lang?: string;
  icon?: ReactNode;
  tone?: "danger" | "warning" | "info" | "success";
}

// pro jednu hodnotu pouzij radia ovladana sipkami, pro zmenu stranky SubNavigation.
// kratke prepinace sdileji podklad a vyplni radek, stretch u delsich voleb povoli rust podle mista.
// pro dlouhe popisky pouzij wrap. scroll pouzij pro kratke filtry s posuvem po radku.
// icons patri kratke rade ikon s pristupnym popisem a napovedou.
// categories drzi kratke predvolby v jednom radku a odhali aktivni volbu i pri ovladani sipkami.
export function ChoiceGroup<T extends string>({
  label,
  showLabel = false,
  options,
  onDragPointerDown,
  value,
  onChange,
  disabled = false,
  optionContext,
  selectedRef,
  required = false,
  variant = "default",
  layout = variant === "default" ? "wrap" : "scroll",
  stretch = variant !== "filter",
  className,
}: {
  label: string;
  showLabel?: boolean;
  onDragPointerDown?: (event: PointerEvent<HTMLElement>, value: T) => void;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  optionContext?: string;
  selectedRef?: Ref<HTMLInputElement>;
  required?: boolean;
  layout?: "icons" | "wrap" | "scroll" | "list" | "methods" | "grid" | "cards" | "swatches";
  variant?: "default" | "filter" | "categories";
  stretch?: boolean;
  className?: string;
}) {
  const name = useId();
  const categories = variant === "categories";
  const strip = layout === "scroll" && (categories || variant === "filter");
  const segmented =
    layout === "icons" ||
    layout === "wrap" ||
    layout === "scroll" ||
    (layout === "grid" && variant === "filter");
  const tabValue = options.some((option) => option.value === value) ? value : options[0]?.value;
  const ref = useActiveNavigation<HTMLDivElement>(
    value,
    ".ui-choice:has(> input:checked)",
    layout === "scroll" ? (strip ? "tabs" : "nearest") : segmented ? "selection" : "none",
  );
  const group = (
    <div
      ref={ref}
      className={cn("ui-choice-group", categories && "ui-option-categories", className)}
      data-layout={layout}
      data-segmented={segmented || undefined}
      data-variant={categories ? "filter" : variant}
      data-stretch={stretch}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((option) => (
        <Tooltip key={option.value} label={categories || option.content ? option.label : undefined}>
          <label
            data-drag-source={!!onDragPointerDown || undefined}
            onPointerDown={disabled ? undefined : (e) => onDragPointerDown?.(e, option.value)}
            className="ui-choice"
            data-tone={option.tone}
            lang={option.lang}
          >
            <input
              ref={option.value === value ? selectedRef : undefined}
              type="radio"
              tabIndex={option.value === tabValue ? 0 : -1}
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={disabled}
              required={required}
              aria-label={optionContext ? `${option.label}: ${optionContext}` : option.label}
              aria-describedby={
                option.description != null && option.description !== "" && option.content == null
                  ? `${name}-${option.value}-description`
                  : undefined
              }
              onChange={() => onChange(option.value)}
            />
            <span>
              {(layout === "methods" || layout === "cards") && option.content == null ? (
                <MethodContent
                  icon={option.icon}
                  label={option.label}
                  description={option.description}
                  descriptionId={`${name}-${option.value}-description`}
                  indicator={<Check size={16} aria-hidden="true" className="ui-method-check" />}
                />
              ) : (
                <>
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
                </>
              )}
            </span>
          </label>
        </Tooltip>
      ))}
    </div>
  );
  const content = strip ? <ChoiceStrip list={ref}>{group}</ChoiceStrip> : group;
  return showLabel ? (
    <fieldset className="ui-field">
      <legend>{label}</legend>
      {content}
    </fieldset>
  ) : (
    content
  );
}
