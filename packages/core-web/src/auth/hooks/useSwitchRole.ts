import { useMutation, useQueryClient } from "@tanstack/react-query";

import { i18n as moduleI18n, useTranslation as useModuleTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { toast } from "../../ui/feedback/toast";
import { switchRole } from "../api";
import { loginDestination } from "../routes";
import { replaceAuthUser } from "../session";
import { useAuthStore } from "../store";

export function useSwitchRole() {
  useModuleTranslation("core");
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: switchRole,
    onSuccess: async (user, _role, version) => {
      if (!(await replaceAuthUser(queryClient, user, version))) return;
      router.replace(loginDestination(user));
      toast.success(moduleI18n.t("core:copy.activeRoleChanged"));
    },
    onError: (error: Error, _role, version) => {
      if (version === useAuthStore.getState().sessionVersion) toast.error(error.message);
    },
  });
}
