import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Button, ButtonLink } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { Input } from "../../ui/forms/Input";
import { AuthFrame } from "../components/AuthFrame";
import { identityApi, secondFactor, validSecondFactor } from "../identity-api";

export function PasswordResetView({ activation = false }: { activation?: boolean }) {
  const { t } = useTranslation();
  const [values, set] = useState({ email: "", token: "", password: "", confirm: "", factor: "" });
  const [complete, setComplete] = useState(activation);
  const request = useMutation({
    mutationFn: () => identityApi.requestReset(values.email.trim()),
    retry: false,
    gcTime: 0,
    onSuccess: () => setComplete(true),
  });
  const reset = useMutation({
    mutationFn: () => {
      const body = { token: values.token.trim(), new_password: values.password };
      return activation
        ? identityApi.activate(body)
        : identityApi.reset({ ...body, ...secondFactor(values.factor.trim()) });
    },
    retry: false,
    gcTime: 0,
    onSuccess: () => set({ email: "", token: "", password: "", confirm: "", factor: "" }),
  });
  const valid =
    values.token.trim().length >= 50 &&
    values.password.length >= 12 &&
    values.password.trim().length > 0 &&
    values.password === values.confirm &&
    (!values.factor || validSecondFactor(values.factor.trim()));
  return (
    <AuthFrame
      title={t(activation ? "identity.activate" : "identity.forgot")}
      description={
        reset.isSuccess
          ? undefined
          : t(activation ? "identity.activationHint" : "identity.resetHint")
      }
    >
      {reset.isSuccess ? (
        <p role="status">{t(activation ? "identity.activated" : "identity.resetDone")}</p>
      ) : (
        <form
          className="ui-stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (complete ? valid : !!values.email.trim()) {
              if (complete) reset.mutate();
              else request.mutate();
            }
          }}
        >
          <fieldset disabled={request.isPending || reset.isPending} className="ui-stack">
            {!complete ? (
              <Input
                label={t("identity.email")}
                type="email"
                autoComplete="email"
                value={values.email}
                onChange={(event) => set({ ...values, email: event.target.value })}
                required
              />
            ) : (
              <>
                {request.isSuccess && <p role="status">{t("identity.requestAccepted")}</p>}
                <Input
                  label={t(activation ? "identity.activationCode" : "identity.token")}
                  type={activation ? "password" : "text"}
                  value={values.token}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={200}
                  required
                  onChange={(event) => set({ ...values, token: event.target.value })}
                />
                <Input
                  label={t("security.newPassword")}
                  type="password"
                  autoComplete="new-password"
                  value={values.password}
                  minLength={12}
                  maxLength={128}
                  required
                  onChange={(event) => set({ ...values, password: event.target.value })}
                />
                <Input
                  label={t("security.confirmPassword")}
                  type="password"
                  autoComplete="new-password"
                  value={values.confirm}
                  required
                  onChange={(event) => set({ ...values, confirm: event.target.value })}
                />
                {!activation && (
                  <>
                    <Input
                      label={t("identity.factor")}
                      value={values.factor}
                      autoComplete="one-time-code"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={100}
                      onChange={(event) => set({ ...values, factor: event.target.value })}
                    />
                    <p>{t("identity.factorHint")}</p>
                  </>
                )}
              </>
            )}
            <Button
              type="submit"
              disabled={complete && !valid}
              isLoading={request.isPending || reset.isPending}
            >
              {t(
                activation
                  ? "identity.activate"
                  : complete
                    ? "identity.reset"
                    : "identity.requestReset",
              )}
            </Button>
            {!complete && (
              <Button variant="secondary" onClick={() => setComplete(true)}>
                {t("identity.haveToken")}
              </Button>
            )}
          </fieldset>
          {(request.error != null || reset.error != null) && (
            <ErrorState error={request.error ?? reset.error} />
          )}
        </form>
      )}
      <ButtonLink variant="secondary" href="/login">
        {t("auth.signIn")}
      </ButtonLink>
    </AuthFrame>
  );
}
