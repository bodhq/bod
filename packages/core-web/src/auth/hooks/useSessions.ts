import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { toast } from "../../ui/feedback/toast";
import { getSessions } from "../api";
import { authPaths } from "../routes";
import { replaceAuthUser, revokeSessionsInOrder } from "../session";
import { useAuthStore, useAuthUser } from "../store";

export function useSessions(enabled = true) {
  const user = useAuthUser();
  return useQuery({
    queryKey: ["sessions"],
    queryFn: ({ signal }) => getSessions({ signal }),
    enabled: enabled && !!user,
  });
}

function useRevokeSessions<T>(toIds: (value: T) => string[], successMessage: string) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: (value: T) =>
      revokeSessionsInOrder(toIds(value), useAuthStore.getState().sessionVersion),
    onSuccess: async ({ currentRevoked }, _value, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      if (currentRevoked) {
        if (!(await replaceAuthUser(queryClient, null, version))) return;
        router.replace(authPaths.login);
      } else {
        toast.success(successMessage);
      }
    },
    onError: (error: Error, _value, version) => {
      if (version === useAuthStore.getState().sessionVersion)
        toast.error(error.message || t("security.revokeError"));
    },
    onSettled: async (_data, _error, _value, version) => {
      if (version === useAuthStore.getState().sessionVersion) {
        await queryClient.invalidateQueries({ queryKey: ["sessions"] });
      }
    },
  });
}

export function useRevokeSession() {
  const { t } = useTranslation();
  return useRevokeSessions<string>((id) => [id], t("security.sessionRevoked"));
}

export function useRevokeMultipleSessions() {
  const { t } = useTranslation();
  return useRevokeSessions<string[]>((ids) => ids, t("security.sessionsRevoked"));
}
