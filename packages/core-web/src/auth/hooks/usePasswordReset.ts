import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { useTranslation } from "../../i18n/runtime";
import { identityApi } from "../identity-api";
import { resetPasswordLimits, secondFactor } from "../validations";
import { useStepFocus } from "./useStepFocus";

type ResetStep = "request" | "sent" | "code" | "password" | "done";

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
  } = useForm<ResetFields>();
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
  useStepFocus(
    step === "done" ? null : requesting ? "email" : step === "password" ? "password" : "token",
    setFocus,
    action.isPending,
  );

  function changeStep(next: ResetStep) {
    action.reset();
    reset({
      email: next === "request" ? email.current : "",
      token: "",
      factor: "",
      password: "",
      confirm: "",
    });
    setStep(next);
  }
  function toggleRequest() {
    if (step === "password") {
      action.reset();
      reset({ token: getValues("token"), factor: getValues("factor"), password: "", confirm: "" });
      setStep("code");
      return;
    }
    if (requesting) email.current = getValues("email");
    changeStep(requesting ? "code" : "request");
  }
  const { min, max } = resetPasswordLimits;
  const length =
    min === null || max === null
      ? t("identity.passwordInvalid")
      : t("identity.passwordLength", { min, max });
  function feedback(name: keyof ResetFields, messages: Record<string, string>, hint?: string) {
    const issue = errors[name];
    const reserveErrors = Object.values(messages);
    if (hint) reserveErrors.push(hint);
    return {
      error: issue ? (messages[issue.type] ?? reserveErrors[0]) : undefined,
      description: issue ? undefined : hint,
      reserveErrors,
    };
  }
  return {
    step,
    register,
    fields: {
      email: feedback("email", { validate: t("identity.invalidEmail") }),
      token: feedback("token", { validate: t("identity.incompleteCode") }),
      password: feedback("password", { length, blank: t("identity.passwordSpaces") }, length),
      confirm: feedback("confirm", {
        required: t("identity.repeatPassword"),
        matches: t("security.passwordMismatch"),
      }),
      factor: feedback(
        "factor",
        { validate: t("identity.factorInvalid") },
        t("identity.resetFactor"),
      ),
    },
    toggleRequest,
    submit: handleSubmit((data) => {
      // kod a druhy faktor overi server spolecne s novym heslem.
      if (!activation && (step === "code" || step === "sent")) {
        setStep("password");
        return;
      }
      action.mutate(data);
    }),
    pending: action.isPending,
    clearError: action.isError ? action.reset : undefined,
    error: action.error,
  };
}
