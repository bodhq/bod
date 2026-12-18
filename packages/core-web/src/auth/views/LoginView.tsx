import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { FormFeedback } from "../../ui/forms/FormFeedback";
import { Input } from "../../ui/forms/Input";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { isSecondFactorRequired } from "../api";
import { AuthFrame } from "../components/AuthFrame";
import { useAuth } from "../hooks/useAuth";
import { useLoginError } from "../hooks/useLoginError";
import { secondFactor, validSecondFactor } from "../identity-api";
import { type LoginFormData, loginSchema } from "../validations";

export default function LoginView() {
  const { t } = useTranslation();
  return (
    <AuthFrame title={t("auth.title")}>
      <LoginForm />
    </AuthFrame>
  );
}

function LoginForm() {
  const { t } = useTranslation();
  useLoginError();
  const {
    loginAsync,
    error: authError,
    errorCode,
    activationRequired,
    clearLoginError,
  } = useAuth();
  const formId = useId();
  const [showFactor, setShowFactor] = useState(false);
  const [factor, setFactor] = useState("");
  const [factorError, setFactorError] = useState(false);
  const factorInput = useRef<HTMLInputElement>(null);
  const previousStep = useRef(false);

  const {
    register,
    getValues,
    setValue,
    setFocus,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: "",
      password: "",
    },
  });

  useEffect(() => {
    if (isSubmitting || previousStep.current === showFactor) return;
    previousStep.current = showFactor;
    if (showFactor) factorInput.current?.focus();
    else setFocus("username");
  }, [showFactor, isSubmitting, setFocus]);

  const onSubmit = async (data: LoginFormData) => {
    if (showFactor && !validSecondFactor(factor)) {
      setFactorError(true);
      factorInput.current?.focus();
      return;
    }
    try {
      await loginAsync(data.username, data.password, showFactor ? secondFactor(factor) : {});
    } catch (error) {
      if (isSecondFactorRequired(error)) setShowFactor(true);
    }
  };

  const feedbackId = `${formId}-feedback`;
  function feedback() {
    if (errors.username && errors.password) return t("auth.credentialsRequired");
    if (errors.username) return t("auth.usernameRequired");
    if (errors.password) return t("auth.passwordRequired");
    if (factorError) return t("identity.factorInvalid");
    if (activationRequired) return t("auth.activationRequired");
    if (showFactor && errorCode === "AUTH_INVALID_CREDENTIALS") return t("identity.factorFailed");
    return authError;
  }

  return (
    <>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="login-form"
        onInput={authError ? clearLoginError : undefined}
      >
        <FormFeedback
          id={feedbackId}
          hint={t(showFactor ? "identity.factorHint" : "auth.description")}
          error={feedback()}
        />
        <fieldset disabled={isSubmitting} className="login-fields">
          {!showFactor && (
            <>
              <Input
                id={`${formId}-username`}
                label={t("auth.username")}
                error={!!errors.username}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby={errors.username || authError ? feedbackId : undefined}
                {...register("username")}
              />
              <Input
                id={`${formId}-password`}
                label={t("auth.password")}
                type="password"
                error={!!errors.password}
                autoComplete="current-password"
                aria-describedby={errors.password || authError ? feedbackId : undefined}
                {...register("password")}
              />
            </>
          )}

          {showFactor && (
            <div className="ui-stack">
              <p>{t("identity.factorFor", { username: getValues("username") })}</p>
              <Input
                ref={factorInput}
                aria-describedby={feedbackId}
                id={`${formId}-factor`}
                label={t("identity.factor")}
                value={factor}
                autoComplete="one-time-code"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={100}
                error={factorError || errorCode === "AUTH_INVALID_CREDENTIALS"}
                onChange={(event) => {
                  setFactor(event.target.value.trim());
                  setFactorError(false);
                }}
              />
            </div>
          )}
          <Button type="submit" variant="primary" className="w-full" isLoading={isSubmitting}>
            {t(showFactor ? "identity.verifyLogin" : "auth.signIn")}
          </Button>
        </fieldset>
      </form>
      <div className="login-recovery">
        {showFactor && (
          <NavigationButton
            size="default"
            disabled={isSubmitting}
            onClick={() => {
              setShowFactor(false);
              setFactor("");
              setFactorError(false);
              setValue("password", "");
              clearLoginError();
            }}
          >
            {t("identity.otherAccount")}
          </NavigationButton>
        )}
        <NavigationLink href="/activate">{t("identity.activate")}</NavigationLink>
        <NavigationLink href="/password-reset">{t("identity.forgot")}</NavigationLink>
      </div>
    </>
  );
}
