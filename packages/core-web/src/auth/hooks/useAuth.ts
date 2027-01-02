import type { ApiError } from "../../api/api-errors";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { isUnauthenticated } from "../../api/api-errors";
import { useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { toast } from "../../ui/feedback/toast";
import { login as apiLogin, logout as apiLogout, isSecondFactorRequired } from "../api";
import { authPaths } from "../routes";
import { replaceAuthUser } from "../session";
import { useAuthStore } from "../store";

export function useAuth() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const version = () => useAuthStore.getState().sessionVersion;

  const loginMutation = useMutation({
    gcTime: 0,
    retry: false,
    onMutate: version,
    mutationFn: (args: Parameters<typeof apiLogin>) => apiLogin(...args),
    onSuccess: async (user, _variables, startedVersion) => {
      await replaceAuthUser(queryClient, user, startedVersion);
    },
  });
  const error: ApiError | null =
    loginMutation.context === version() && !isSecondFactorRequired(loginMutation.error)
      ? loginMutation.error
      : null;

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
      router.replace(authPaths.login);
    },
    onError: (_error, _variables, startedVersion) => {
      if (version() === startedVersion) toast.error(t("auth.logoutError"));
    },
  });

  return {
    isPending: loginMutation.isPending || logoutMutation.isPending,
    error: error?.message ?? null,
    errorCode: error?.code,
    activationRequired: error?.reason === "account_activation_required",
    clearLoginError: loginMutation.reset,
    loginAsync: (...args: Parameters<typeof apiLogin>) => loginMutation.mutateAsync(args),
    logoutAsync: () => logoutMutation.mutateAsync(),
  };
}
