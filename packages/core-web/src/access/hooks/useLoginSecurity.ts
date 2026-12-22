import type { RolePolicy, UserRead } from "@bod/api-client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useMfaStatus } from "../../account/hooks/useMfaSettings";
import { methodsApi } from "../../auth/methods-api";
import { secondFactor, validSecondFactor } from "../../auth/validations";
import { useTranslation } from "../../i18n/runtime";
import { toast } from "../../ui/feedback/toast";

function useVerification() {
  const { status, canManage } = useMfaStatus();
  const [password, setPassword] = useState("");
  const [factor, setFactor] = useState("");
  const mfa = !!status.data?.enabled;
  const valid = canManage && !!status.data && !!password && (!mfa || validSecondFactor(factor));
  return {
    status,
    canManage,
    password,
    setPassword,
    factor,
    setFactor,
    mfa,
    valid,
    proof: () => ({ password, ...secondFactor(mfa ? factor : "") }),
  };
}

export function useLoginPolicy(code: string, onClose: () => void) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const verification = useVerification();
  const queryKey = ["access", "login-policy", code];
  const current = useQuery({ queryKey, queryFn: ({ signal }) => methodsApi.policy(code, signal) });
  const [draft, setDraft] = useState<RolePolicy>();
  const policy = draft ?? current.data;
  const save = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: async (value: RolePolicy) =>
      methodsApi.savePolicy(code, { ...verification.proof(), policy: value }),
    onSuccess: (value) => {
      client.setQueryData(queryKey, value);
      void client.invalidateQueries({ queryKey: ["identity"] });
      toast.success(t("methods.saved"));
      onClose();
    },
    onError: (error) => {
      if ("status" in error && error.status === 409) {
        verification.setPassword("");
        verification.setFactor("");
        setDraft(undefined);
        void current.refetch();
      }
    },
  });
  function change(key: Exclude<keyof RolePolicy, "revision">, value: boolean) {
    if (!policy) return;
    const next = { ...policy, [key]: value };
    if (!next.passkey) next.passkey_alone = false;
    setDraft(next);
  }
  const valid = !!draft && verification.valid && !current.isFetching && !save.isPending;
  return {
    current,
    verification,
    policy,
    change,
    save,
    valid,
    submit: () => {
      if (valid && draft) save.mutate(draft);
    },
  };
}

export function useRecoverAccess(account: UserRead) {
  const client = useQueryClient();
  const verification = useVerification();
  const [username, setUsername] = useState("");
  const recover = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: () =>
      methodsApi.recover(account.id, { ...verification.proof(), confirmed_username: username }),
    onSuccess: () => {
      verification.setPassword("");
      verification.setFactor("");
      void client.invalidateQueries({ queryKey: ["access", "users"] });
      void client.invalidateQueries({ queryKey: ["identity", "mfa"] });
    },
  });
  const valid =
    verification.mfa &&
    verification.valid &&
    username === account.username &&
    !recover.isPending &&
    !recover.isSuccess;
  return {
    verification,
    username,
    setUsername,
    recover,
    valid,
    submit: () => {
      if (valid) recover.mutate();
    },
  };
}
