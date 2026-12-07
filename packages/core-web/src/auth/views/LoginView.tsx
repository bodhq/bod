import { zodResolver } from "@hookform/resolvers/zod";
import { Suspense, useId } from "react";
import { useForm } from "react-hook-form";

import { ThemeToggle } from "../../appearance/ThemeToggle";
import { LanguageChoice } from "../../i18n/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { Logo } from "../../ui/brand/Logo";
import { Input } from "../../ui/forms/Input";
import { Panel } from "../../ui/layout/Panel";
import { useAuth } from "../hooks/useAuth";
import { useLoginError } from "../hooks/useLoginError";
import "../login.css";
import { type LoginFormData, loginSchema } from "../validations";

export default function LoginView() {
  const { t } = useTranslation();
  return (
    <div className="login-view relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-(--color-background) p-4 text-(--color-foreground) sm:p-8">
      <div className="login-pattern" aria-hidden="true">
        <div className="login-pattern__tiles" />
      </div>
      <ThemeToggle className="absolute top-4 right-4 z-20 sm:top-6 sm:right-6" />

      <main className="relative z-10 w-full max-w-sm">
        <Panel>
          <header className="mb-8 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">{t("auth.title")}</h1>
            <p className="mt-2 text-sm text-(--color-muted-foreground)">{t("auth.description")}</p>
          </header>

          <Suspense
            fallback={
              <div
                className="flex h-52 items-center justify-center"
                role="status"
                aria-label={t("common.loading")}
              >
                <div className="size-6 animate-spin rounded-full border-2 border-(--color-primary) border-t-transparent" />
              </div>
            }
          >
            <LoginForm />
            <div className="mt-6">
              <LanguageChoice />
            </div>
          </Suspense>
        </Panel>
        <footer className="absolute top-full left-0 right-0 mt-5 flex items-center justify-center gap-2 text-center">
          <span className="text-xs text-(--color-muted-foreground)">{t("auth.poweredBy")}</span>
          <Logo className="h-4 w-auto text-(--color-muted-foreground)" />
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
      // Error is handled in useAuth hook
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
            {...register("username")}
          />
          <Input
            id={`${formId}-password`}
            label={t("auth.password")}
            type="password"
            error={errors.password ? t("auth.passwordRequired") : undefined}
            autoComplete="current-password"
            {...register("password")}
          />
        </div>

        <Button type="submit" variant="default" className="w-full" isLoading={isSubmitting}>
          {t("auth.signIn")}
        </Button>
      </fieldset>
    </form>
  );
}
