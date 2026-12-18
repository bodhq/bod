import type { LoginRequestWritable } from "@bod/api-client";
import type { ApiError } from "../../api/api-errors";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { isUnauthenticated } from "../../api/api-errors";
import { useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { toast } from "../../ui/feedback/toast";
import { login as apiLogin, logout as apiLogout, isSecondFactorRequired } from "../api";
import { replaceAuthUser } from "../session";
import { useAuthStore } from "../store";

export function useAuth() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<Error | null>(null);
  const version = () => useAuthStore.getState().sessionVersion;

  const loginMutation = useMutation({
    gcTime: 0,
    retry: false,
    onMutate: version,
    mutationFn: ({
      username,
      password,
      factor,
    }: {
      username: string;
      password: string;
      factor: Pick<LoginRequestWritable, "otp" | "recovery_code">;
    }) => apiLogin(username, password, factor),
    onSuccess: async (user, _variables, startedVersion) => {
      if (!(await replaceAuthUser(queryClient, user, startedVersion))) return;
      router.replace("/app");
    },
    onError: (err: Error, _variables, startedVersion) => {
      if (version() !== startedVersion) return;
      if (!isSecondFactorRequired(err)) setError(err);
    },
  });

  const logoutMutation = useMutation({
    onMutate: version,
    mutationFn: async () => {
      try {
        await apiLogout();
      } catch (error) {
        if (!isUnauthenticated(error)) throw error;
      }
    },
    onSuccess: async (_data, _variables, startedVersion) => {
      if (!(await replaceAuthUser(queryClient, null, startedVersion))) return;
      router.replace("/login");
    },
    onError: (_error, _variables, startedVersion) => {
      if (version() === startedVersion) toast.error(t("auth.logoutError"));
    },
  });

  return {
    isPending: loginMutation.isPending || logoutMutation.isPending,
    error: error?.message ?? null,
    errorCode: (error as ApiError | null)?.code,
    activationRequired: (error as ApiError | null)?.reason === "account_activation_required",
    clearLoginError: () => setError(null),
    loginAsync: (
      username: string,
      password: string,
      factor: Pick<LoginRequestWritable, "otp" | "recovery_code"> = {},
    ) => {
      setError(null);
      return loginMutation.mutateAsync({ username, password, factor });
    },
    logoutAsync: () => logoutMutation.mutateAsync(),
  };
}
