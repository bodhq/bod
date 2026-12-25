import type { ReactNode } from "react";

import { cn } from "../../utils";
import { focusDialogError } from "../overlays/focus";

export interface FieldProps {
  label?: string;
  description?: string;
  error?: boolean | string;
  fieldWidth?: "full" | "standard" | "short";
}

export function fieldDescription(
  id: string,
  description?: string,
  error?: boolean | string,
  external?: string,
) {
  return (
    [external, description && `${id}-description`, typeof error === "string" && `${id}-error`]
      .filter(Boolean)
      .join(" ") || undefined
  );
}

// pro popisek a chybu jednoho vstupu, neobaluj jim dalsi pojmenovane pole.
export function Field({
  id,
  label,
  labelAction,
  description,
  error,
  fieldWidth = "full",
  className,
  children,
}: FieldProps & { id: string; className?: string; labelAction?: ReactNode; children: ReactNode }) {
  return (
    <div className={cn("ui-field", className)} data-width={fieldWidth}>
      {label && <label htmlFor={id}>{label}</label>}
      {children}
      {label && labelAction && <div className="ui-field-action">{labelAction}</div>}
      {description && (
        <p id={`${id}-description`} className="field-description">
          {description}
        </p>
      )}
      {typeof error === "string" && (
        <p id={`${id}-error`} className="field-error" ref={focusDialogError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
