import { useId } from "react";
import { Navigate, useLocation } from "react-router";

import { useTranslation } from "../../i18n/runtime";
import { useSearchParams } from "../../routing";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { Input } from "../../ui/forms/Input";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { AlternativeLogin, PasskeyButton } from "../components/AlternativeLogin";
import { AuthForm } from "../components/AuthForm";
import { AuthContent } from "../components/AuthFrame";
import { FactorInput } from "../components/CodeInput";
import { useAlternativeLogin } from "../hooks/useAlternativeLogin";
import { useLoginForm } from "../hooks/useLoginForm";
import { useLoginMethods } from "../hooks/useLoginMethods";
import { usePasskeyAutofill } from "../hooks/usePasskeyAutofill";
import { useSessionCheck } from "../hooks/useSessionCheck";
import { authPaths, loginDestination } from "../routes";

export default function LoginView() {
  const { t } = useTranslation();
  const { state } = useLocation();
  const session = useSessionCheck("public");
  if (session.user)
    return <Navigate to={loginDestination(session.user, state?.returnTo)} replace />;
  if (session.state === "loading") {
    return (
      <>
        <span className="sr-only" role="status">
          {t("common.loading")}
        </span>
        <div className="login-fields login-placeholder" data-skeleton-group="" aria-hidden="true">
          <Skeleton variant="title" />
          <Skeleton />
          <Skeleton variant="control" />
          <Skeleton variant="control" />
          <Skeleton variant="control" />
          <Skeleton variant="title" />
          <Skeleton variant="title" />
        </div>
      </>
    );
  }
  return (
    <AuthContent title={t("auth.title")}>
      <LoginForm />
    </AuthContent>
  );
}

function LoginForm() {
  const { t } = useTranslation();
  const expired = useSearchParams().get("error") === "unauthorized";
  const { state } = useLocation();
  const feedbackId = useId();
  const methods = useLoginMethods();
  const alternative = useAlternativeLogin();
  const {
    register,
    errors,
    showFactor,
    username,
    switchAccount,
    submit,
    pending,
    clearError,
    factorInvalid,
    error,
  } = useLoginForm();
  usePasskeyAutofill(
    methods.passkey &&
      !showFactor &&
      !pending &&
      alternative.step === "password" &&
      !alternative.action.isPending,
    alternative.action.mutate,
  );

  if (alternative.step !== "password")
    return <AlternativeLogin model={alternative} methods={methods} />;
  const reset = (
    <NavigationLink href={authPaths.reset} state={state}>
      {t("identity.forgot")}
    </NavigationLink>
  );
  return (
    <AuthForm
      afterSubmit={
        !showFactor && methods.passkey ? (
          <PasskeyButton model={alternative} disabled={pending} />
        ) : null
      }
      onSubmit={alternative.action.isPending ? (event) => event.preventDefault() : submit}
      pending={pending}
      disabled={alternative.action.isPending}
      clearError={() => {
        clearError?.();
        if (alternative.action.isError) alternative.action.reset();
      }}
      feedback={{
        id: feedbackId,
        hint: t(showFactor ? "identity.factorHint" : expired ? "auth.expired" : "auth.description"),
        error: alternative.message ?? error,
      }}
      submitLabel={t(showFactor ? "identity.verifyLogin" : "auth.signIn")}
      alternatives={
        <>
          {!showFactor && methods.available && (
            <NavigationButton
              size="default"
              disabled={pending || alternative.action.isPending}
              onClick={() => {
                clearError?.();
                alternative.show(methods.school || methods.email ? "choice" : "device");
              }}
            >
              {t(methods.school || methods.email ? "methods.more" : "methods.device")}
            </NavigationButton>
          )}
          {showFactor && (
            <NavigationButton size="default" disabled={pending} onClick={switchAccount}>
              {t("identity.otherAccount")}
            </NavigationButton>
          )}
          <NavigationLink href={authPaths.activate} state={state}>
            {t("identity.activate")}
          </NavigationLink>
          {showFactor && reset}
        </>
      }
    >
      {showFactor ? (
        <div className="ui-stack">
          <p>{t("identity.factorFor", { username })}</p>
          <FactorInput
            required
            aria-describedby={feedbackId}
            error={factorInvalid}
            {...register("factor")}
          />
        </div>
      ) : (
        <>
          <Input
            label={t("auth.username")}
            error={!!errors.username}
            autoComplete={methods.passkey ? "username webauthn" : "username"}
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={feedbackId}
            {...register("username")}
          />
          <Input
            label={t("auth.password")}
            labelAction={reset}
            type="password"
            error={!!errors.password}
            autoComplete="current-password"
            aria-describedby={feedbackId}
            {...register("password")}
          />
        </>
      )}
    </AuthForm>
  );
}
