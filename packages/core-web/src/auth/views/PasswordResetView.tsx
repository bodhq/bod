import { zCompleteResetWritable, zRequestReset } from "@bod/api-client/zod.gen";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { useForm } from "react-hook-form";

import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { FormFeedback } from "../../ui/forms/FormFeedback";
import { Input } from "../../ui/forms/Input";
import { NavigationButton, NavigationLink } from "../../ui/navigation/NavigationButton";
import { AuthFrame } from "../components/AuthFrame";
import { identityApi, secondFactor, validSecondFactor } from "../identity-api";

type ResetFields = {
  email: string;
  token: string;
  password: string;
  confirm: string;
  factor: string;
};

export function PasswordResetView({ activation = false }: { activation?: boolean }) {
  const { t } = useTranslation();
  const feedbackId = useId();
  const [step, setStep] = useState<"request" | "sent" | "code" | "done">(
    activation ? "code" : "request",
  );
  const complete = step !== "request";
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    clearErrors,
    formState: { errors },
  } = useForm<ResetFields>({ shouldUnregister: true });
  const action = useMutation({
    mutationFn: async (data: ResetFields): Promise<"sent" | "done"> => {
      if (!complete) {
        await identityApi.requestReset(data.email.trim());
        return "sent";
      }
      const body = { token: data.token.trim(), new_password: data.password };
      if (activation) await identityApi.activate(body);
      else await identityApi.reset({ ...body, ...secondFactor(data.factor.trim()) });
      return "done";
    },
    retry: false,
    gcTime: 0,
    onSuccess: (result) => {
      setStep(result);
      reset();
      action.reset();
    },
  });
  const done = step === "done";

  useEffect(() => {
    if (complete && !activation && !done) setFocus("token");
  }, [activation, complete, done, setFocus]);

  function feedback() {
    if (errors.email) return t("identity.invalidEmail");
    if (errors.token) return t("identity.incompleteCode");
    if (errors.password)
      return t(
        errors.password.type === "blank" ? "security.passwordBlank" : "identity.passwordLength",
      );
    if (errors.confirm) return t("security.passwordMismatch");
    if (errors.factor) return t("identity.factorInvalid");
    return action.error;
  }

  return (
    <AuthFrame title={t(activation ? "identity.activate" : "identity.forgot")}>
      {done ? (
        <p role="status">{t(activation ? "identity.activated" : "identity.resetDone")}</p>
      ) : (
        <form
          className="login-form"
          noValidate
          aria-describedby={feedbackId}
          onInput={action.isError ? () => action.reset() : undefined}
          onSubmit={handleSubmit((data) => action.mutate(data))}
        >
          <FormFeedback
            id={feedbackId}
            hint={t(
              activation
                ? "identity.activationHint"
                : complete
                  ? "identity.resetCodeHint"
                  : "identity.resetHint",
            )}
            error={feedback()}
            status={step === "sent" ? t("identity.resetSent") : undefined}
          />
          <fieldset disabled={action.isPending} className="login-fields">
            {!complete ? (
              <Input
                label={t("identity.email")}
                type="email"
                autoComplete="email"
                required
                error={!!errors.email}
                aria-describedby={feedbackId}
                {...register("email", {
                  validate: (value) => zRequestReset.shape.email.safeParse(value.trim()).success,
                })}
              />
            ) : (
              <>
                <Input
                  label={t(activation ? "identity.activationCode" : "identity.token")}
                  type={activation ? "password" : "text"}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  error={!!errors.token}
                  aria-describedby={feedbackId}
                  {...register("token", {
                    validate: (value) =>
                      zCompleteResetWritable.shape.token.safeParse(value.trim()).success,
                  })}
                />
                <Input
                  label={t("security.newPassword")}
                  type="password"
                  autoComplete="new-password"
                  required
                  error={!!errors.password}
                  aria-describedby={feedbackId}
                  {...register("password", {
                    deps: "confirm",
                    validate: {
                      blank: (value) => !value || Boolean(value.trim()),
                      length: (value) =>
                        zCompleteResetWritable.shape.new_password.safeParse(value).success,
                    },
                  })}
                />
                <Input
                  label={t("security.confirmPassword")}
                  type="password"
                  autoComplete="new-password"
                  required
                  error={!!errors.confirm}
                  aria-describedby={feedbackId}
                  {...register("confirm", {
                    validate: (value, fields) => !!value && value === fields.password,
                  })}
                />
                {!activation && (
                  <Input
                    label={t("identity.factor")}
                    description={t("identity.resetFactor")}
                    autoComplete="one-time-code"
                    autoCapitalize="none"
                    spellCheck={false}
                    error={!!errors.factor}
                    aria-describedby={errors.factor ? feedbackId : undefined}
                    {...register("factor", {
                      validate: (value) => !value.trim() || validSecondFactor(value.trim()),
                    })}
                  />
                )}
              </>
            )}
            <Button type="submit" isLoading={action.isPending}>
              {t(
                activation
                  ? "identity.activate"
                  : complete
                    ? "identity.reset"
                    : "identity.requestReset",
              )}
            </Button>
          </fieldset>
        </form>
      )}
      <div className="login-recovery">
        {!complete && (
          <NavigationButton
            size="default"
            disabled={action.isPending}
            onClick={() => {
              clearErrors();
              action.reset();
              setStep("code");
            }}
          >
            {t("identity.haveToken")}
          </NavigationButton>
        )}
        <NavigationLink href="/login">{t("auth.signIn")}</NavigationLink>
      </div>
    </AuthFrame>
  );
}
