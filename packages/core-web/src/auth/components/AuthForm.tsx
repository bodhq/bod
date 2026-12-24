import type { ComponentProps, ReactNode } from "react";

import { Button } from "../../ui/actions/Button";
import { FormFeedback } from "../../ui/forms/FormFeedback";

type AuthFormProps = {
  onSubmit: NonNullable<ComponentProps<"form">["onSubmit"]>;
  clearError?: () => void;
  feedback: ComponentProps<typeof FormFeedback> & { id: string };
  pending: boolean;
  disabled?: boolean;
  afterSubmit?: ReactNode;
  submitLabel: string;
  children: ReactNode;
  alternatives: ReactNode;
};

// pro odeslani jednoho kroku prihlaseni, formulare nevnoruj.
export function AuthForm({
  onSubmit,
  clearError,
  feedback,
  pending,
  disabled,
  afterSubmit,
  submitLabel,
  children,
  alternatives,
}: AuthFormProps) {
  return (
    <>
      <form
        className="login-form"
        noValidate
        aria-describedby={feedback.id}
        onInput={clearError}
        onSubmit={onSubmit}
      >
        <FormFeedback {...feedback} />
        <fieldset disabled={pending} className="login-fields">
          {children}
          <Button disabled={disabled} type="submit" variant="primary" isLoading={pending}>
            {submitLabel}
          </Button>
          {afterSubmit}
        </fieldset>
      </form>
      <div className="login-recovery">{alternatives}</div>
    </>
  );
}
