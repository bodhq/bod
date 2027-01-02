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
  reserveErrors,
  fieldWidth = "full",
  className,
  children,
}: FieldProps & {
  reserveErrors?: readonly string[];
  id: string;
  className?: string;
  labelAction?: ReactNode;
  children: ReactNode;
}) {
  const message = typeof error === "string" && (
    <p id={`${id}-error`} className="field-error" ref={focusDialogError} role="alert">
      {error}
    </p>
  );
  return (
    <div className={cn("ui-field", className)} data-width={fieldWidth}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className="ui-field-body">
        {children}
        {description && (
          <p id={`${id}-description`} className="field-description">
            {description}
          </p>
        )}
        {reserveErrors?.length ? (
          <div className="ui-field-feedback">
            {[...new Set(reserveErrors)].map((text) => (
              <span key={text} aria-hidden="true" data-message={text} />
            ))}
            {message}
          </div>
        ) : (
          message
        )}
      </div>
      {label && labelAction && <div className="ui-field-action">{labelAction}</div>}
    </div>
  );
}
