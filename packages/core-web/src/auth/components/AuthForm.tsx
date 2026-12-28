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
  stackAlternatives?: boolean;
};

// pro jednotny odstup napovedy, obsahu a navratu ve vsech vstupnich krocich.
export function AuthStep({
  children,
  alternatives,
  stackAlternatives,
}: {
  children: ReactNode;
  alternatives?: ReactNode;
  stackAlternatives?: boolean;
}) {
  return (
    <div className="login-step">
      {children}
      {alternatives && (
        <div className="login-recovery" data-stack={stackAlternatives || undefined}>
          {alternatives}
        </div>
      )}
    </div>
  );
}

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
  stackAlternatives,
}: AuthFormProps) {
  return (
    <AuthStep alternatives={alternatives} stackAlternatives={stackAlternatives}>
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
          <Button disabled={disabled} type="submit" variant="primary" size="lg" isLoading={pending}>
            {submitLabel}
          </Button>
          {afterSubmit && <div className="login-alternative">{afterSubmit}</div>}
        </fieldset>
      </form>
    </AuthStep>
  );
}
