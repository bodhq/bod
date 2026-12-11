import type { ReactNode } from "react";

import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronDown, X } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../actions/Button";
import { NavigationButton } from "../navigation/NavigationButton";
import { Field, type FieldProps, fieldDescription } from "./Field";

export function DatePickerField({
  label,
  title,
  summary,
  description,
  error,
  disabled,
  fieldWidth,
  className,
  onOpen,
  onApply,
  applyLabel,
  children,
}: FieldProps & {
  title: string;
  summary: string;
  disabled?: boolean;
  className?: string;
  onOpen: () => void;
  onApply?: () => void;
  applyLabel?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const bindTrigger = useCallback((element: HTMLButtonElement | null) => {
    setContainer(element?.closest("dialog") ?? null);
  }, []);
  const [open, setOpen] = useState(false);
  return (
    <Field
      id={id}
      label={label}
      description={description}
      error={error}
      fieldWidth={fieldWidth}
      className={className}
    >
      <Popover.Root
        open={open}
        modal="trap-focus"
        onOpenChange={(next) => {
          if (next) onOpen();
          setOpen(next);
        }}
      >
        <Popover.Trigger
          id={id}
          ref={bindTrigger}
          type="button"
          tabIndex={0}
          className="ui-control ui-select-control ui-date-range-control"
          disabled={disabled}
          aria-label={t("copy.labelValue", { label: title, value: summary })}
          aria-invalid={Boolean(error)}
          aria-describedby={fieldDescription(id, description, error)}
        >
          <CalendarDays size={18} aria-hidden="true" />
          <span className="ui-select-value">{summary}</span>
          <ChevronDown size={16} className="ui-select-chevron" aria-hidden="true" />
        </Popover.Trigger>
        <Popover.Portal container={container ?? undefined}>
          <Popover.Positioner
            className="ui-select-positioner ui-date-range-positioner"
            positionMethod="fixed"
            sideOffset={8}
            align="start"
            collisionPadding={4}
            collisionAvoidance={{ side: "shift", align: "shift" }}
          >
            <Popover.Popup
              ref={popup}
              className="ui-panel ui-select-popup ui-date-range-popup"
              aria-label={title}
              initialFocus={() =>
                popup.current?.querySelector<HTMLElement>('.ui-calendar-day[tabindex="0"]') ?? true
              }
            >
              <div className="ui-date-range-heading">
                <Popover.Title>{title}</Popover.Title>
                <NavigationButton aria-label={t("date.close")} onClick={() => setOpen(false)}>
                  <X size={16} aria-hidden="true" />
                </NavigationButton>
              </div>
              {children}
              <div className="ui-date-range-footer">
                <Button
                  disabled={!onApply}
                  onClick={() => {
                    if (!onApply) return;
                    onApply();
                    setOpen(false);
                  }}
                >
                  {applyLabel ?? t("date.apply")}
                </Button>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </Field>
  );
}
