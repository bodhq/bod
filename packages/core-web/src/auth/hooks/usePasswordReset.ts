import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { useTranslation } from "../../i18n/runtime";
import { identityApi } from "../identity-api";
import { secondFactor } from "../validations";
import { useStepFocus } from "./useStepFocus";

type ResetStep = "request" | "sent" | "code" | "done";
type ResetFields = {
  email: string;
  token: string;
  password: string;
  confirm: string;
  factor: string;
};

export function usePasswordReset(activation: boolean) {
  const { t } = useTranslation();
  const email = useRef("");
  const [step, setStep] = useState<ResetStep>(activation ? "code" : "request");
  const requesting = step === "request";
  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    getValues,
    formState: { errors },
  } = useForm<ResetFields>({ shouldUnregister: true });
  const action = useMutation({
    mutationFn: async (data: ResetFields): Promise<"sent" | "done"> => {
      if (requesting) {
        email.current = data.email.trim();
        await identityApi.requestReset(email.current);
        return "sent";
      }
      const body = { token: data.token.trim(), new_password: data.password };
      if (activation) await identityApi.activate(body);
      else await identityApi.reset({ ...body, ...secondFactor(data.factor.trim()) });
      return "done";
    },
    retry: false,
    gcTime: 0,
    onSuccess: changeStep,
  });
  useStepFocus(step === "done" ? null : requesting ? "email" : "token", setFocus, action.isPending);

  function changeStep(next: ResetStep) {
    action.reset();
    reset(next === "request" ? { email: email.current } : {});
    setStep(next);
  }
  function toggleRequest() {
    if (requesting) email.current = getValues("email");
    changeStep(requesting ? "code" : "request");
  }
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
  return {
    step,
    register,
    errors,
    toggleRequest,
    submit: handleSubmit((data) => action.mutate(data)),
    pending: action.isPending,
    clearError: action.isError ? action.reset : undefined,
    error: feedback(),
  };
}
