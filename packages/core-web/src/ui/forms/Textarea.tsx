import type { TextareaHTMLAttributes } from "react";

import { forwardRef, useId, useImperativeHandle, useLayoutEffect, useRef } from "react";

import { updateScrollEdges } from "../navigation/scroll-edges";
import { Field, type FieldProps, fieldDescription } from "./Field";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldProps {
  autoGrow?: boolean;
}

// pro vice radku volneho textu, pro kratky nazev pouzij Input.
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  {
    id,
    label,
    description,
    error,
    fieldWidth,
    autoGrow,
    className,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const control = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => control.current as HTMLTextAreaElement, []);
  const resizeRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const node = control.current;
    if (!node || !autoGrow || globalThis.CSS?.supports?.("field-sizing", "content")) return;
    const resize = () => {
      node.style.height = "auto";
      node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
    };
    resizeRef.current = resize;
    let width = node.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === node.clientWidth) return;
      width = node.clientWidth;
      resize();
    });
    observer.observe(node);
    node.addEventListener("input", resize);
    return () => {
      observer.disconnect();
      node.removeEventListener("input", resize);
      node.style.height = "";
      resizeRef.current = null;
    };
  }, [autoGrow]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: text se meni i po odeslani nebo vlozeni emoji
  useLayoutEffect(() => {
    resizeRef.current?.();
  }, [autoGrow, props.value]);
  // Hodnota pole se může změnit i bez změny rozměrů nebo potomků v DOM.
  useLayoutEffect(() => {
    const node = control.current;
    if (!node) return;
    const update = () => updateScrollEdges(node);
    const observer = new ResizeObserver(update);
    observer.observe(node);
    node.addEventListener("scroll", update, { passive: true });
    node.addEventListener("blur", update);
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
      node.removeEventListener("blur", update);
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: programová změna hodnoty nevyvolá input
  useLayoutEffect(() => {
    const node = control.current;
    if (node && node !== document.activeElement) updateScrollEdges(node);
  }, [props.value]);
  return (
    <Field
      id={fieldId}
      label={label}
      description={description}
      error={error}
      fieldWidth={fieldWidth}
      className={className}
    >
      <textarea
        {...props}
        ref={control}
        id={fieldId}
        className={
          autoGrow
            ? "ui-control ui-textarea-grow"
            : props.rows
              ? "ui-control resize-y"
              : "ui-control min-h-28 resize-y"
        }
        aria-invalid={invalid ?? Boolean(error)}
        aria-describedby={fieldDescription(fieldId, description, error, describedBy)}
      />
    </Field>
  );
});
