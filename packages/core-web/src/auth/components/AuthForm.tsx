import type { ComponentProps, ReactNode } from "react";

import { Button } from "../../ui/actions/Button";
import { FormFeedback } from "../../ui/forms/FormFeedback";

type AuthFormProps = {
  onSubmit: NonNullable<ComponentProps<"form">["onSubmit"]>;
  clearError?: () => void;
  feedback: ComponentProps<typeof FormFeedback> & { id: string };
  pending: boolean;
  submitLabel: string;
  children: ReactNode;
  alternatives: ReactNode;
};

export function AuthForm({
  onSubmit,
  clearError,
  feedback,
  pending,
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
          <Button type="submit" variant="primary" isLoading={pending}>
            {submitLabel}
          </Button>
        </fieldset>
      </form>
      <div className="login-recovery">{alternatives}</div>
    </>
  );
}
