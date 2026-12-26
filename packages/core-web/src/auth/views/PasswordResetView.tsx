import { useId } from "react";
import { useLocation } from "react-router";

import { useTranslation } from "../../i18n/runtime";
import { ButtonLink } from "../../ui/actions/Button";
import { FormFeedback } from "../../ui/forms/FormFeedback";
import { Input } from "../../ui/forms/Input";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { AuthForm, AuthStep } from "../components/AuthForm";
import { AuthContent } from "../components/AuthFrame";
import { CodeInput, FactorInput } from "../components/CodeInput";
import { usePasswordReset } from "../hooks/usePasswordReset";
import { authPaths } from "../routes";
import { resetRules } from "../validations";

export function PasswordResetView({ activation = false }: { activation?: boolean }) {
  const { t } = useTranslation();
  const feedbackId = useId();
  const { state } = useLocation();
  const { step, register, fields, submit, pending, clearError, error, toggleRequest } =
    usePasswordReset(activation);
  const requesting = step === "request";
  const title =
    step === "done"
      ? activation
        ? "identity.activatedTitle"
        : "identity.resetDoneTitle"
      : activation
        ? "identity.activate"
        : "identity.resetTitle";

  return (
    <AuthContent title={t(title)}>
      {step === "done" ? (
        <AuthStep>
          <div className="login-form">
            <FormFeedback status={t(activation ? "identity.activated" : "identity.resetDone")} />
            <ButtonLink href={authPaths.login} state={state} variant="primary" replace>
              {t("auth.signIn")}
            </ButtonLink>
          </div>
        </AuthStep>
      ) : (
        <AuthForm
          onSubmit={submit}
          pending={pending}
          clearError={clearError}
          feedback={{
            id: feedbackId,
            hint: t(
              activation
                ? "identity.activationHint"
                : requesting
                  ? "identity.resetHint"
                  : "identity.resetCodeHint",
            ),
            error,
            status: step === "sent" ? t("identity.resetSent") : undefined,
          }}
          submitLabel={t(
            activation
              ? "identity.activate"
              : requesting
                ? "identity.requestReset"
                : "identity.reset",
          )}
          alternatives={
            <>
              {!activation && (
                <NavigationButton size="default" disabled={pending} onClick={toggleRequest}>
                  {t(requesting ? "identity.haveToken" : "identity.backToRequest")}
                </NavigationButton>
              )}
              <NavigationLink href={authPaths.login} state={state}>
                {t("auth.signIn")}
              </NavigationLink>
            </>
          }
        >
          <div className="login-credentials">
            {requesting ? (
              <Input
                label={t("identity.email")}
                type="email"
                autoComplete="email"
                required
                {...fields.email}
                {...register("email", { validate: resetRules.email })}
              />
            ) : (
              <>
                <CodeInput
                  label={t(activation ? "identity.activationCode" : "identity.token")}
                  type={activation ? "password" : "text"}
                  required
                  {...fields.token}
                  {...register("token", { validate: resetRules.token })}
                />
                <Input
                  label={t("security.newPassword")}
                  type="password"
                  autoComplete="new-password"
                  required
                  {...fields.password}
                  {...register("password", { deps: "confirm", validate: resetRules.password })}
                />
                <Input
                  label={t("security.confirmPassword")}
                  type="password"
                  autoComplete="new-password"
                  required
                  {...fields.confirm}
                  {...register("confirm", { validate: resetRules.confirm })}
                />
                {!activation && (
                  <FactorInput
                    {...fields.factor}
                    {...register("factor", { validate: resetRules.factor })}
                  />
                )}
              </>
            )}
          </div>
        </AuthForm>
      )}
    </AuthContent>
  );
}
