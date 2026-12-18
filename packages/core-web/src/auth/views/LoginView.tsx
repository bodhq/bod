import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Input } from "../../ui/forms/Input";
import { Link } from "../../ui/navigation/Link";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { isSecondFactorRequired } from "../api";
import { AuthFrame } from "../components/AuthFrame";
import { useAuth } from "../hooks/useAuth";
import { useLoginError } from "../hooks/useLoginError";
import { secondFactor, validSecondFactor } from "../identity-api";
import { type LoginFormData, loginSchema } from "../validations";

export default function LoginView() {
  const { t } = useTranslation();
  return (
    <AuthFrame title={t("auth.title")} description={t("auth.description")}>
      <LoginForm />
    </AuthFrame>
  );
}

function LoginForm() {
  const { t } = useTranslation();
  useLoginError();
  const { loginAsync, error: authError, errorCode, clearLoginError } = useAuth();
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

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="login-form">
      {authError && (
        <p id={`${formId}-auth-error`} className="text-sm text-(--color-destructive)" role="alert">
          {showFactor && errorCode === "AUTH_INVALID_CREDENTIALS"
            ? t("identity.factorFailed")
            : authError}
        </p>
      )}

      <fieldset disabled={isSubmitting} className="login-fields disabled:opacity-70">
        {!showFactor && (
          <div className="flex flex-col gap-5">
            <Input
              id={`${formId}-username`}
              label={t("auth.username")}
              error={errors.username ? t("auth.usernameRequired") : undefined}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby={authError ? `${formId}-auth-error` : undefined}
              {...register("username")}
            />
            <Input
              id={`${formId}-password`}
              label={t("auth.password")}
              type="password"
              error={errors.password ? t("auth.passwordRequired") : undefined}
              autoComplete="current-password"
              aria-describedby={authError ? `${formId}-auth-error` : undefined}
              {...register("password")}
            />
          </div>
        )}

        {showFactor && (
          <div className="ui-stack">
            <p>{t("identity.factorFor", { username: getValues("username") })}</p>
            <Input
              ref={factorInput}
              aria-describedby={authError ? `${formId}-auth-error` : undefined}
              id={`${formId}-factor`}
              label={t("identity.factor")}
              description={t("identity.factorHint")}
              value={factor}
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={100}
              error={factorError ? t("identity.factorInvalid") : undefined}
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
        {showFactor && (
          <NavigationButton
            size="default"
            aria-label={t("identity.otherAccount")}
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
      </fieldset>
      <div className="login-recovery">
        <Link className="nav-link" href="/activate">
          {t("identity.activate")}
        </Link>
        <Link className="nav-link" href="/password-reset">
          {t("identity.forgot")}
        </Link>
      </div>
    </form>
  );
}
