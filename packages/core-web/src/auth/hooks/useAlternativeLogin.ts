import type { DeviceCode, LoginGrant } from "@bod/api-client";

import { zDeviceRequest } from "@bod/api-client/zod.gen";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import { useTranslation } from "../../i18n/runtime";
import { forgetSchool, methodsApi, schoolCallback } from "../methods-api";
import { replaceAuthUser } from "../session";
import { useAuthStore } from "../store";
import { resetRules, validSecondFactor } from "../validations";

type Step =
  | "password"
  | "choice"
  | "email"
  | "sent"
  | "link"
  | "school"
  | "device"
  | "waiting"
  | "factor"
  | "restart";

function initialStep(hash: string, search: string): Step {
  if (hash.startsWith("#email-login=")) return "link";
  const params = new URLSearchParams(search);
  if (params.has("state")) return params.has("code") ? "school" : "restart";
  return "password";
}

export function useAlternativeLogin() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(() => initialStep(location.hash, location.search));
  const [callback] = useState(() => (step === "school" ? schoolCallback(location.search) : null));
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("email-login"));
  const [value, setValue] = useState("");
  const [device, setDevice] = useState<DeviceCode>();
  const [ticket, setTicket] = useState("");
  useEffect(() => {
    if (
      location.hash.startsWith("#email-login=") ||
      new URLSearchParams(location.search).has("state")
    ) {
      navigate(location.pathname, { replace: true, state: location.state });
    }
  }, [location, navigate]);
  useEffect(() => {
    if (step !== "waiting" || !device) return;
    const timeout = setTimeout(() => {
      setDevice(undefined);
      setStep("restart");
    }, device.expires_in * 1000);
    return () => clearTimeout(timeout);
  }, [device, step]);

  const action = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (method: Step | "passkey" | "redirect" | LoginGrant) => {
      const version = useAuthStore.getState().sessionVersion;
      async function finish(key: string, factor?: string) {
        try {
          const user = await methodsApi.finish(key, factor);
          await replaceAuthUser(client, user, version);
        } catch (error) {
          setStep("restart");
          throw error;
        }
      }
      async function accept(grant: LoginGrant) {
        if (grant.factor_required) {
          setTicket(grant.ticket);
          setValue("");
          setStep("factor");
        } else await finish(grant.ticket);
      }
      if (typeof method !== "string") return accept(method);
      switch (method) {
        case "passkey":
          return accept(await methodsApi.passkey());
        case "redirect":
          return methodsApi.startSchool();
        case "email":
          await methodsApi.sendLink(value.trim());
          setStep("sent");
          return;
        case "device":
          setDevice(await methodsApi.device(value.trim().toLowerCase()));
          setStep("waiting");
          return;
        case "waiting":
          if (device) return accept(await methodsApi.verifyDevice(device.ticket));
          return;
        case "link":
          if (token) return accept(await methodsApi.verifyLink(token));
          break;
        case "school":
          forgetSchool();
          if (callback) return accept(await methodsApi.verifySchool(callback));
          break;
        case "factor":
          return finish(ticket, value.trim());
      }
      setStep("restart");
    },
  });
  const valid =
    step === "email"
      ? resetRules.email(value)
      : step === "device"
        ? zDeviceRequest.shape.username.safeParse(value.trim().toLowerCase()).success
        : step === "factor"
          ? validSecondFactor(value.trim())
          : true;
  const error = action.error;
  const message = !error
    ? undefined
    : error.name === "NotAllowedError" || error.name === "AbortError"
      ? t("methods.cancelled")
      : step === "waiting"
        ? t("methods.waiting")
        : step === "restart" || step === "link" || step === "school"
          ? t("methods.retry")
          : error.message;
  return {
    step,
    value,
    setValue,
    device,
    valid,
    action,
    message,
    show(next: Step) {
      action.reset();
      setValue("");
      setTicket("");
      setDevice(undefined);
      setStep(next);
    },
  };
}
