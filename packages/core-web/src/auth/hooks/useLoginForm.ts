import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { useTranslation } from "../../i18n/runtime";
import { isSecondFactorRequired } from "../api";
import {
  type LoginFormData,
  loginSchema,
  passwordMessages,
  secondFactor,
  usernameMessages,
} from "../validations";
import { useAuth } from "./useAuth";
import { useStepFocus } from "./useStepFocus";

export function useLoginForm() {
  const { t } = useTranslation();
  const {
    loginAsync,
    isPending,
    error: authError,
    errorCode,
    activationRequired,
    clearLoginError,
  } = useAuth();
  const [showFactor, setShowFactor] = useState(false);
  const {
    register,
    control,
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
  const hasUsername = useWatch({
    control,
    name: "username",
    compute: (value) => Boolean(value?.trim()),
  });
  const names = usernameMessages();
  const passwords = passwordMessages();
  const usernameError = !errors.username
    ? undefined
    : !hasUsername
      ? names.required
      : errors.username.type === "invalid_format"
        ? names.format
        : names.length;
  const passwordError = errors.password
    ? errors.password.type === "too_big"
      ? passwords.length
      : passwords.required
    : undefined;
  const factorError = errors.factor
    ? t("identity.factorInvalid")
    : rejectedFactor
      ? t("identity.factorFailed")
      : undefined;

  return {
    register,
    usernameErrors: Object.values(names),
    passwordErrors: Object.values(passwords),
    usernameError,
    passwordError,
    factorError,
    showFactor,
    switchAccount,
    username: getValues("username"),
    // mistni validace nesmi prerusit rozpracovanou nabidku pristupoveho klice
    pending: isPending,
    submit: handleSubmit(submit),
    clearError: authError ? clearLoginError : undefined,
    error: activationRequired ? t("auth.activationRequired") : rejectedFactor ? null : authError,
  };
}
