import { useId } from "react";
import { Navigate, useLocation } from "react-router";

import { useTranslation } from "../../i18n/runtime";
import { useSearchParams } from "../../routing";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { Input } from "../../ui/forms/Input";
import { Stack } from "../../ui/layout/Flow";
import { Link } from "../../ui/navigation/Link";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { AlternativeLogin, PasskeyButton } from "../components/AlternativeLogin";
import { AuthForm } from "../components/AuthForm";
import { AuthContent } from "../components/AuthFrame";
import { FactorInput } from "../components/CodeInput";
import { LoginPlaceholder } from "../components/LoginPlaceholder";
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
  const methods = useLoginMethods(session.state !== "loading" && !session.user);
  if (session.user)
    return <Navigate to={loginDestination(session.user, state?.returnTo)} replace />;
  return (
    <AuthContent title={t("auth.title")}>
      {session.state === "loading" ? (
        <LoginPlaceholder methods={methods} />
      ) : (
        <LoginForm methods={methods} />
      )}
    </AuthContent>
  );
}

function LoginForm({ methods }: { methods: ReturnType<typeof useLoginMethods> }) {
  const { t } = useTranslation();
  const expired = useSearchParams().get("error") === "unauthorized";
  const { state } = useLocation();
  const feedbackId = useId();
  const alternative = useAlternativeLogin();
  const {
    register,
    usernameErrors,
    passwordErrors,
    usernameError,
    passwordError,
    showFactor,
    username,
    switchAccount,
    submit,
    pending,
    clearError,
    factorError,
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
  const reset = { href: authPaths.reset, state, children: t("identity.forgot") };
  return (
    <AuthForm
      stackAlternatives
      afterSubmit={
        !showFactor && methods.loadingPasskey ? (
          <Skeleton variant="control" />
        ) : !showFactor && methods.passkey ? (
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
          {!showFactor && methods.loading && <Skeleton variant="control" />}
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
          {showFactor && <NavigationLink {...reset} />}
        </>
      }
    >
      {showFactor ? (
        <Stack>
          <p>{t("identity.factorFor", { username })}</p>
          <FactorInput
            required
            reserveErrors={[t("identity.factorInvalid"), t("identity.factorFailed")]}
            error={factorError}
            {...register("factor")}
          />
        </Stack>
      ) : (
        <div className="login-credentials">
          <Input
            label={t("auth.username")}
            required
            reserveErrors={usernameErrors}
            error={usernameError}
            autoComplete={methods.passkey ? "username webauthn" : "username"}
            autoCapitalize="none"
            spellCheck={false}
            {...register("username")}
          />
          <Input
            label={t("auth.password")}
            labelAction={<Link className="ui-link" {...reset} />}
            type="password"
            required
            reserveErrors={passwordErrors}
            error={passwordError}
            autoComplete="current-password"
            {...register("password")}
          />
        </div>
      )}
    </AuthForm>
  );
}
