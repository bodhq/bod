import type { FocusEvent, InputHTMLAttributes, ReactNode } from "react";

import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useId, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../navigation/NavigationButton";
import { Field, type FieldProps, fieldDescription } from "./Field";
import { SearchControl } from "./SearchControl";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldProps {
  // pro hledani ve vysledcich otevrene nabidky, ne pro filtr stranky
  searchVariant?: "field" | "results";
  labelAction?: ReactNode;
  // pro stabilni formular predej vsechny mozne lokalizovane chyby pole
  reserveErrors?: readonly string[];
}

// pro jeden radek s pristupnym popiskem, pro delsi poznamku pouzij Textarea.
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    labelAction,
    reserveErrors,
    description,
    error,
    fieldWidth,
    searchVariant,
    className,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  if (props.type === "hidden") return <input {...props} id={inputId} ref={ref} />;
  const password =
    props.type === "password" &&
    (props.autoComplete === "current-password" || props.autoComplete === "new-password");
  const control = {
    ...props,
    tabIndex: props.tabIndex ?? 0,
    id: inputId,
    className: "ui-control",
    "aria-invalid": invalid ?? Boolean(error),
    "aria-describedby": fieldDescription(inputId, description, error, describedBy),
  };
  return (
    <Field
      id={inputId}
      label={label}
      labelAction={labelAction}
      reserveErrors={reserveErrors}
      description={description}
      error={error}
      fieldWidth={fieldWidth}
      className={className}
    >
      {password ? (
        <PasswordControl {...control} ref={ref} />
      ) : props.type === "search" ? (
        <SearchControl variant={searchVariant}>
          <input {...control} ref={ref} />
        </SearchControl>
      ) : (
        <input {...control} ref={ref} />
      )}
    </Field>
  );
});

const PasswordControl = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function PasswordControl(props, ref) {
    const { t } = useTranslation();
    const [visible, setVisible] = useState(false);
    const label = t(visible ? "auth.hidePassword" : "auth.showPassword");
    const Icon = visible ? EyeOff : Eye;
    function hideOnExit(event: FocusEvent<HTMLElement>) {
      if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setVisible(false);
    }
    return (
      <div className="ui-password-control">
        <input
          {...props}
          ref={ref}
          onBlur={(event) => {
            hideOnExit(event);
            props.onBlur?.(event);
          }}
          type={visible ? "text" : "password"}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
        />
        <NavigationButton
          aria-controls={props.id}
          aria-label={label}
          title={label}
          tooltipSide="bottom"
          disabled={props.disabled}
          onBlur={hideOnExit}
          onMouseDown={(event) => {
            event.preventDefault();
            const button = event.currentTarget;
            if (!button.parentElement?.contains(document.activeElement)) button.focus();
          }}
          onClick={() => setVisible((current) => !current)}
        >
          <Icon aria-hidden="true" size={18} />
        </NavigationButton>
      </div>
    );
  },
);
