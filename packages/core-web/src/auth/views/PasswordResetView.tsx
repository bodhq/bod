import { useId } from "react";
import { useLocation } from "react-router";

import { useTranslation } from "../../i18n/runtime";
import { ButtonLink } from "../../ui/actions/Button";
import { Input } from "../../ui/forms/Input";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { AuthForm } from "../components/AuthForm";
import { AuthContent } from "../components/AuthFrame";
import { CodeInput, FactorInput } from "../components/CodeInput";
import { usePasswordReset } from "../hooks/usePasswordReset";
import { authPaths } from "../routes";
import { resetRules } from "../validations";

export function PasswordResetView({ activation = false }: { activation?: boolean }) {
  const { t } = useTranslation();
  const feedbackId = useId();
  const { state } = useLocation();
  const { step, register, errors, submit, pending, clearError, error, toggleRequest } =
    usePasswordReset(activation);
  const requesting = step === "request";

  return (
    <AuthContent title={t(activation ? "identity.activate" : "identity.forgot")}>
      {step === "done" ? (
        <>
          <p role="status">{t(activation ? "identity.activated" : "identity.resetDone")}</p>
          <ButtonLink href={authPaths.login} state={state} variant="primary" replace>
            {t("auth.signIn")}
          </ButtonLink>
        </>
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
          {requesting ? (
            <Input
              label={t("identity.email")}
              type="email"
              autoComplete="email"
              required
              error={!!errors.email}
              aria-describedby={feedbackId}
              {...register("email", { validate: resetRules.email })}
            />
          ) : (
            <>
              <CodeInput
                label={t(activation ? "identity.activationCode" : "identity.token")}
                type={activation ? "password" : "text"}
                required
                error={!!errors.token}
                aria-describedby={feedbackId}
                {...register("token", { validate: resetRules.token })}
              />
              <Input
                label={t("security.newPassword")}
                type="password"
                autoComplete="new-password"
                required
                error={!!errors.password}
                aria-describedby={feedbackId}
                {...register("password", { deps: "confirm", validate: resetRules.password })}
              />
              <Input
                label={t("security.confirmPassword")}
                type="password"
                autoComplete="new-password"
                required
                error={!!errors.confirm}
                aria-describedby={feedbackId}
                {...register("confirm", { validate: resetRules.confirm })}
              />
              {!activation && (
                <FactorInput
                  description={t("identity.resetFactor")}
                  error={!!errors.factor}
                  aria-describedby={errors.factor ? feedbackId : undefined}
                  {...register("factor", { validate: resetRules.factor })}
                />
              )}
            </>
          )}
        </AuthForm>
      )}
    </AuthContent>
  );
}
