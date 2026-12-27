import type { KeySummary } from "@bod/api-client";

import { zDeviceApprovalWritable, zKeySetupWritable } from "@bod/api-client/zod.gen";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import { readDeviceCode } from "../../auth/device-approval";
import { useLoginMethods } from "../../auth/hooks/useLoginMethods";
import { forgetSchool, methodsApi, schoolCallback } from "../../auth/methods-api";
import { secondFactor, validSecondFactor } from "../../auth/validations";
import { useTranslation } from "../../i18n/runtime";
import { toast } from "../../ui/feedback/toast";

export type MethodAction =
  | { kind: "add" | "link" | "unlink" | "approve" | "confirmLink" }
  | { kind: "remove"; key: KeySummary };

export function useLinkedMethods(mfa: boolean) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const methods = useLoginMethods();
  const location = useLocation();
  const navigate = useNavigate();
  const [callback] = useState(() =>
    location.search.includes("state=") ? schoolCallback(location.search) : null,
  );
  const [scanned, setScanned] = useState(() =>
    callback ? undefined : readDeviceCode(location.hash),
  );
  const [action, setAction] = useState<MethodAction | null>(() =>
    callback ? { kind: "confirmLink" } : null,
  );
  const [password, setPassword] = useState("");
  const [factor, setFactor] = useState("");
  const [value, setValue] = useState("");
  const linked = useQuery({
    queryKey: ["identity", "linked"],
    queryFn: ({ signal }) => methodsApi.linked(signal),
  });
  useEffect(() => {
    if (new URLSearchParams(location.search).has("state")) {
      forgetSchool();
      if (!callback) toast.error(t("methods.retry"));
      navigate(location.pathname, { replace: true, state: location.state });
    }
  }, [location, navigate, t, callback]);

  useEffect(() => {
    if (!location.hash.startsWith("#device=") || callback) return;
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: location.state },
    );
  }, [location, navigate, callback]);

  useEffect(() => {
    if (!scanned || linked.isPending) return;
    setScanned(undefined);
    if (!linked.data?.policy.device) return;
    setValue(scanned);
    setAction({ kind: "approve" });
  }, [scanned, linked.data, linked.isPending]);

  function close() {
    setAction(null);
    setPassword("");
    setFactor("");
    setValue("");
    save.reset();
  }

  const names = new Set(linked.data?.passkeys.map((key) => key.name));
  let index = 1;
  while (names.has(t("methods.defaultKey", { index }))) index++;
  const defaultName = t("methods.defaultKey", { index });
  const name = value.trim() || defaultName;
  const code = value.replace(/\s/g, "").toUpperCase();
  const valid =
    action?.kind === "confirmLink" ||
    (!!password &&
      (!mfa || validSecondFactor(factor)) &&
      (action?.kind !== "add" || zKeySetupWritable.shape.name.safeParse(name).success) &&
      (action?.kind !== "approve" || zDeviceApprovalWritable.shape.code.safeParse(code).success));
  const save = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async () => {
      const proof = { password, ...secondFactor(factor) };
      switch (action?.kind) {
        case "add":
          await methodsApi.addKey(name, proof);
          break;
        case "remove":
          await methodsApi.removeKey(action.key.id, proof);
          break;
        case "approve":
          await methodsApi.approve(code, proof);
          break;
        case "link":
          await methodsApi.setupSchool(proof);
          break;
        case "unlink":
          await methodsApi.unlinkSchool(proof);
          break;
        case "confirmLink":
          if (callback) await methodsApi.linkSchool(callback);
          break;
      }
    },
    onSuccess: async () => {
      if (action?.kind === "link") return;
      toast.success(t(action?.kind === "approve" ? "methods.approved" : "methods.saved"));
      close();
      await client.invalidateQueries({ queryKey: ["identity"] });
    },
    onError: () => {
      setFactor("");
      setPassword("");
    },
  });
  const error = save.error;
  const message = !error
    ? null
    : error.name === "InvalidStateError"
      ? t("methods.duplicate")
      : error.name === "NotAllowedError" || error.name === "AbortError"
        ? t("methods.cancelled")
        : action?.kind === "approve"
          ? t("methods.codeFailed")
          : action?.kind === "confirmLink"
            ? t("methods.retry")
            : error;
  return {
    defaultName,
    methods,
    linked,
    action,
    setAction,
    close,
    save,
    password,
    setPassword,
    factor,
    setFactor,
    value,
    setValue,
    valid,
    message,
  };
}
