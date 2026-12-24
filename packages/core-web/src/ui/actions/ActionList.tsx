import type { PointerEvent, ReactNode } from "react";

import { ChevronRight } from "lucide-react";
import { useId } from "react";

import { MethodContent } from "../forms/MethodContent";
import { DragHandle } from "./DragHandle";

// pro souvisejici akce nad jednim objektem, pro cile stranek pouzij NavList.
export function ActionList<T extends string>({
  label,
  options,
  onDragPointerDown,
  onSelect,
}: {
  label: string;
  onDragPointerDown?: (event: PointerEvent<HTMLElement>, value: T) => void;
  options: readonly {
    value: T;
    label: string;
    description: ReactNode;
    icon: ReactNode;
    disabled?: boolean;
  }[];
  onSelect: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset aria-label={label} className="ui-choice-group" data-layout="methods">
      {options.map((option) => {
        const descriptionId = `${id}-${option.value}`;
        return (
          <button
            data-drag-source={!!onDragPointerDown || undefined}
            onPointerDown={(e) => onDragPointerDown?.(e, option.value)}
            key={option.value}
            type="button"
            className="ui-choice ui-selection"
            data-variant="list"
            disabled={option.disabled}
            aria-label={option.label}
            aria-describedby={descriptionId}
            onClick={() => onSelect(option.value)}
          >
            <span>
              <MethodContent
                icon={option.icon}
                label={option.label}
                description={option.description}
                descriptionId={descriptionId}
                indicator={
                  !option.disabled &&
                  (onDragPointerDown ? (
                    <DragHandle />
                  ) : (
                    <ChevronRight size={16} aria-hidden="true" />
                  ))
                }
              />
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
