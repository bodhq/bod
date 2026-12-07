import { zodResolver } from "@hookform/resolvers/zod";
import { Suspense, useId } from "react";
import { useForm } from "react-hook-form";

import { ThemeToggle } from "../../appearance/ThemeToggle";
import { LanguageChoice } from "../../i18n/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Logo } from "../../ui/brand/Logo";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Input } from "../../ui/forms/Input";
import { PageHeader, useDocumentTitle } from "../../ui/layout/Page";
import { Panel } from "../../ui/layout/Panel";
import { useAuth } from "../hooks/useAuth";
import { useLoginError } from "../hooks/useLoginError";
import "../login.css";
import { type LoginFormData, loginSchema } from "../validations";

export default function LoginView() {
  const { t } = useTranslation();
  useDocumentTitle(t("auth.title"));
  return (
    <div className="login-view">
      <div className="login-pattern" aria-hidden="true">
        <div className="login-pattern__tiles" />
      </div>
      <main className="login-main">
        <Panel className="login-panel">
          <PageHeader
            title={t("auth.title")}
            description={t("auth.description")}
            showAppActions={false}
            showBreadcrumbs={false}
          />

          <Suspense fallback={<LoadingState layout="detail" />}>
            <LoginForm />
            <div className="login-preferences">
              <LanguageChoice />
              <ThemeToggle />
            </div>
          </Suspense>
        </Panel>
        <footer className="login-footer">
          <span>{t("auth.poweredBy")}</span>
          <Logo className="login-logo" />
        </footer>
      </main>
    </div>
  );
}

function LoginForm() {
  const { t } = useTranslation();
  useLoginError();
  const { loginAsync, error: authError } = useAuth();
  const formId = useId();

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
    try {
      await loginAsync(data.username, data.password);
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

        <Button type="submit" variant="primary" className="w-full" isLoading={isSubmitting}>
          {t("auth.signIn")}
        </Button>
      </fieldset>
    </form>
  );
}
