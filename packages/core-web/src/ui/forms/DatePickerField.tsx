import type { ReactNode } from "react";

import { Popover } from "@base-ui/react/popover";
import { CalendarDays, Clock3, X } from "lucide-react";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../actions/Button";
import { MenuChevron } from "../navigation/MenuChevron";
import { NavigationButton } from "../navigation/NavigationButton";
import { observeOverlayContent } from "../overlays/overlay-layout";
import { PopupBounds } from "../overlays/PopupBounds";
import { observeSurfaceHeight } from "../overlays/surface-height";
import { Field, type FieldProps, fieldDescription } from "./Field";

// pro datum s popiskem pole, uvnitr hotoveho Field pouzij DatePicker.
export function DatePickerField({
  label,
  title,
  summary,
  compactSummary,
  description,
  error: fieldError,
  reserveErrors,
  disabled,
  fieldWidth,
  className,
  onOpen,
  onApply,
  applyLabel,
  onClear,
  step,
  timeOnly,
  requiredValue,
  actions,
  hideFooter = false,
  children,
}: FieldProps & {
  reserveErrors?: readonly string[];
  title: string;
  summary: string;
  compactSummary?: string;
  disabled?: boolean;
  className?: string;
  onOpen: () => void;
  onApply?: () => void;
  applyLabel?: string;
  onClear?: () => void;
  step?: "calendar" | "clock" | "range";
  timeOnly?: boolean;
  requiredValue?: string;
  actions?: ReactNode;
  hideFooter?: boolean;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const { t } = useTranslation();
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const applyButton = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const bindTrigger = useCallback((element: HTMLButtonElement | null) => {
    setContainer(element?.closest("dialog") ?? null);
  }, []);
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const error =
    fieldError ??
    (missing && requiredValue === "" && t("copy.completeTheField", { value0: title }));
  const Icon = timeOnly ? Clock3 : CalendarDays;
  const focusTarget = useCallback(
    () =>
      popup.current?.querySelector<HTMLElement>(
        '.ui-calendar-day[tabindex="0"], .ui-clock input[type="radio"][tabindex="0"], .ui-clock-range input',
      ),
    [],
  );
  const bindPopup = useCallback((node: HTMLDivElement | null) => {
    popup.current = node;
    if (!node) return;
    const stop = observeSurfaceHeight(node);
    return () => {
      popup.current = null;
      stop();
    };
  }, []);
  const previousStep = useRef(step);
  useLayoutEffect(() => {
    if (open && step !== previousStep.current && popup.current) {
      popup.current.scrollTop = 0;
      popup.current.querySelector<HTMLElement>(".ui-date-range-content")?.scrollTo({ top: 0 });
      focusTarget()?.focus({ preventScroll: true });
    }
    previousStep.current = step;
  }, [open, step, focusTarget]);
  return (
    <Field
      id={id}
      label={label}
      description={description}
      error={error}
      reserveErrors={reserveErrors}
      fieldWidth={fieldWidth}
      className={className}
    >
      {requiredValue === "" && (
        <input
          hidden
          tabIndex={-1}
          aria-label={title}
          required
          disabled={disabled}
          autoComplete="off"
          onInvalid={(event) => {
            event.preventDefault();
            setMissing(true);
            if (event.currentTarget.form?.querySelector(":invalid") === event.currentTarget)
              document.getElementById(id)?.focus();
          }}
        />
      )}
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
          data-range={compactSummary ? true : undefined}
          disabled={disabled}
          aria-labelledby={compactSummary ? `${id}-title ${id}-summary` : undefined}
          aria-label={
            compactSummary ? undefined : t("copy.labelValue", { label: title, value: summary })
          }
          aria-invalid={Boolean(error)}
          aria-describedby={fieldDescription(id, description, error)}
        >
          <Icon size={18} aria-hidden="true" />
          {compactSummary && (
            <span hidden id={`${id}-title`}>
              {t("copy.labelValue", { label: title, value: "" }).trimEnd()}
            </span>
          )}
          <span className="ui-select-value" id={`${id}-summary`}>
            {compactSummary ? (
              <>
                <span>{summary}</span>
                <span>{compactSummary}</span>
              </>
            ) : (
              summary
            )}
          </span>
          <MenuChevron />
        </Popover.Trigger>
        <Popover.Portal container={container ?? undefined}>
          <PopupBounds>
            {(bounds) => (
              <Popover.Positioner
                {...bounds}
                className="ui-select-positioner ui-date-range-positioner"
                positionMethod="fixed"
                align="start"
                collisionBoundary={[]}
                collisionAvoidance={{ side: "shift", align: "shift" }}
              >
                <Popover.Popup
                  ref={bindPopup}
                  className="ui-panel ui-select-popup ui-date-range-popup"
                  aria-label={title}
                  data-immediate={hideFooter || undefined}
                  initialFocus={() => focusTarget() ?? true}
                  onKeyDown={(event) => {
                    if (
                      (step === "clock" || step === "range") &&
                      event.key === "Enter" &&
                      !event.defaultPrevented &&
                      event.target instanceof HTMLInputElement &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      applyButton.current?.click();
                    }
                  }}
                >
                  <div className="ui-date-range-heading">
                    <Popover.Title>{title}</Popover.Title>
                    <NavigationButton
                      aria-label={t(step ? "common.close" : "date.close")}
                      onClick={() => setOpen(false)}
                    >
                      <X size={16} aria-hidden="true" />
                    </NavigationButton>
                  </div>
                  <div ref={observeOverlayContent} className="ui-date-range-content">
                    {typeof children === "function" ? children(() => setOpen(false)) : children}
                  </div>
                  {!hideFooter && (
                    <div className="ui-date-range-footer">
                      {onClear && (
                        <NavigationButton
                          size="default"
                          aria-label={t("date.clearValue")}
                          onClick={() => {
                            onClear();
                            setOpen(false);
                          }}
                        >
                          {t("date.clearValue")}
                        </NavigationButton>
                      )}
                      {actions ?? (
                        <Button
                          ref={applyButton}
                          disabled={!onApply}
                          onClick={() => {
                            if (!onApply) return;
                            setMissing(false);
                            onApply();
                            setOpen(false);
                          }}
                        >
                          {applyLabel ?? t("date.apply")}
                        </Button>
                      )}
                    </div>
                  )}
                </Popover.Popup>
              </Popover.Positioner>
            )}
          </PopupBounds>
        </Popover.Portal>
      </Popover.Root>
    </Field>
  );
}
