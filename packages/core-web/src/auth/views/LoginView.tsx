import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { useTranslation } from "../../i18n/runtime";
import { Button, ButtonLink } from "../../ui/actions/Button";
import { Input } from "../../ui/forms/Input";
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
  const { loginAsync, error: authError } = useAuth();
  const formId = useId();
  const [showFactor, setShowFactor] = useState(false);
  const [factor, setFactor] = useState("");
  const [factorError, setFactorError] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: "",
      password: "",
    },
  });

  const onSubmit = async (data: LoginFormData) => {
    if (showFactor && !validSecondFactor(factor)) {
      setFactorError(true);
      return;
    }
    try {
      await loginAsync(data.username, data.password, showFactor ? secondFactor(factor) : {});
    } catch {
      // chybu zpracuje useAuth
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {authError && (
        <p id={`${formId}-auth-error`} className="text-sm text-(--color-destructive)" role="alert">
          {authError}
        </p>
      )}

      <fieldset disabled={isSubmitting} className="flex flex-col gap-6 disabled:opacity-70">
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

        {showFactor && (
          <Input
            label={t("identity.factor")}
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
        )}
        <Button
          variant="secondary"
          aria-expanded={showFactor}
          onClick={() => {
            setShowFactor(!showFactor);
            setFactor("");
            setFactorError(false);
          }}
        >
          {t("identity.factorToggle")}
        </Button>
        <Button type="submit" variant="primary" className="w-full" isLoading={isSubmitting}>
          {t("auth.signIn")}
        </Button>
      </fieldset>
      <ButtonLink variant="secondary" href="/password-reset">
        {t("identity.forgot")}
      </ButtonLink>
    </form>
  );
}
