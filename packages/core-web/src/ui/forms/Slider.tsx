import type { CSSProperties, InputHTMLAttributes } from "react";

import { forwardRef, useId, useRef } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Field, type FieldProps, fieldDescription } from "./Field";

// pro vyber bodu v grafu, ktery sam kresli stupnici a aktualni hodnotu
export function PlotRange(
  props: Pick<InputHTMLAttributes<HTMLInputElement>, "onChange" | "onBlur"> & {
    min: number;
    max: number;
    value: number;
    "aria-label": string;
    "aria-valuetext": string;
  },
) {
  return <input type="range" {...props} />;
}

type SliderProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "min" | "max"> &
  FieldProps & { value: number; min: number; max: number; coarseStep?: number };

// pro hodnotu na omezene stupnici, pro presne zadani nabidni i Input.
export const Slider = forwardRef<HTMLInputElement, SliderProps>(function Slider(
  {
    id,
    label,
    description,
    error,
    fieldWidth,
    className,
    min,
    max,
    value,
    coarseStep,
    tabIndex = 0,
    onChange,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture,
    onKeyDown,
    "aria-describedby": describedBy,
    ...props
  },
  ref,
) {
  const { i18n } = useTranslation();
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const fraction = max > min ? (value - min) / (max - min) : 0;
  const fill = Math.max(0, Math.min(1, fraction));
  const motion = useRef<{
    pointer: number;
    x: number;
    at: number;
    coarse: boolean;
    fine: boolean;
  } | null>(null);
  return (
    <Field
      id={inputId}
      label={label}
      description={description}
      error={error}
      fieldWidth={fieldWidth}
      className={className}
    >
      <div className="ui-slider-row">
        <input
          {...props}
          ref={ref}
          id={inputId}
          type="range"
          tabIndex={tabIndex}
          className="ui-slider"
          style={{ ...props.style, "--slider-fill": `${fill * 100}%` } as CSSProperties}
          min={min}
          max={max}
          value={value}
          onPointerDown={(event) => {
            motion.current = {
              pointer: event.pointerId,
              x: event.clientX,
              at: event.timeStamp,
              coarse: false,
              fine: event.shiftKey,
            };
            onPointerDown?.(event);
          }}
          onPointerMove={(event) => {
            const last = motion.current;
            if (last?.pointer === event.pointerId) {
              last.fine = event.shiftKey;
              const elapsed = event.timeStamp - last.at;
              // Sample over a frame so high-frequency pointer events do not make precision flicker.
              if (elapsed >= 16) {
                last.coarse = Math.abs(event.clientX - last.x) / elapsed > 0.5;
                last.x = event.clientX;
                last.at = event.timeStamp;
              }
            }
            onPointerMove?.(event);
          }}
          onPointerUp={(event) => {
            motion.current = null;
            onPointerUp?.(event);
          }}
          onPointerCancel={(event) => {
            motion.current = null;
            onPointerCancel?.(event);
          }}
          onLostPointerCapture={(event) => {
            motion.current = null;
            onLostPointerCapture?.(event);
          }}
          onKeyDown={(event) => {
            motion.current = null;
            onKeyDown?.(event);
          }}
          onChange={(event) => {
            if (coarseStep && motion.current?.coarse && !motion.current.fine) {
              const snapped =
                min +
                Math.round((event.currentTarget.valueAsNumber - min) / coarseStep) * coarseStep;
              event.currentTarget.value = String(Math.max(min, Math.min(max, snapped)));
            }
            onChange?.(event);
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={fieldDescription(inputId, description, error, describedBy)}
        />
        <output htmlFor={inputId}>{value.toLocaleString(i18n.resolvedLanguage)}</output>
        <div className="ui-slider-scale" aria-hidden="true">
          <span>{min}</span>
          <span>{max}</span>
        </div>
      </div>
    </Field>
  );
});
