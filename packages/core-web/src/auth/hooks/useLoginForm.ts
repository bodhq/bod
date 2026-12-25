import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";

import { useTranslation } from "../../i18n/runtime";
import { isSecondFactorRequired } from "../api";
import { type LoginFormData, loginSchema, secondFactor } from "../validations";
import { useAuth } from "./useAuth";
import { useStepFocus } from "./useStepFocus";

export function useLoginForm() {
  const { t } = useTranslation();
  const {
    loginAsync,
    error: authError,
    errorCode,
    activationRequired,
    clearLoginError,
  } = useAuth();
  const [showFactor, setShowFactor] = useState(false);
  const {
    register,
    getValues,
    setValue,
    unregister,
    setFocus,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });
  useStepFocus(showFactor ? "factor" : "username", setFocus, isSubmitting);

  // po odemceni poli vratime jen ztraceny fokus, volbu uzivatele zachovame
  useEffect(() => {
    if (isSubmitting || !authError || document.activeElement !== document.body) return;
    setFocus(showFactor ? "factor" : "password");
  }, [authError, isSubmitting, setFocus, showFactor]);

  async function submit({ username, password, factor }: LoginFormData) {
    try {
      await loginAsync(username, password, secondFactor(factor ?? ""));
    } catch (error) {
      if (isSecondFactorRequired(error)) setShowFactor(true);
    }
  }

  function switchAccount() {
    setShowFactor(false);
    unregister("factor");
    setValue("password", "");
    clearLoginError();
  }

  const rejectedFactor = showFactor && errorCode === "AUTH_INVALID_CREDENTIALS";
  function feedback() {
    if (errors.username && errors.password) return t("auth.credentialsRequired");
    if (errors.username) return t("auth.usernameRequired");
    if (errors.password) return t("auth.passwordRequired");
    if (errors.factor) return t("identity.factorInvalid");
    if (activationRequired) return t("auth.activationRequired");
    if (rejectedFactor) return t("identity.factorFailed");
    return authError;
  }

  return {
    register,
    errors,
    showFactor,
    switchAccount,
    username: getValues("username"),
    pending: isSubmitting,
    submit: handleSubmit(submit),
    clearError: authError ? clearLoginError : undefined,
    factorInvalid: !!errors.factor || rejectedFactor,
    error: feedback(),
  };
}
