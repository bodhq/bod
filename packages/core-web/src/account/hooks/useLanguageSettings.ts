import type { Locale } from "../../i18n/runtime";

import { updateProfileApiV1UsersMePatch } from "@bod/api-client/sdk.gen";
import { useMutation } from "@tanstack/react-query";

import { apiClient } from "../../api/client";
import { apiData } from "../../api/result";
import { useAuthStore } from "../../auth/store";

export function useLanguageSettings() {
  return useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: async (locale: Locale) =>
      apiData(await updateProfileApiV1UsersMePatch({ client: apiClient, body: { locale } })),
    onSuccess: (saved, _locale, version) => {
      const current = useAuthStore.getState();
      if (current.sessionVersion !== version || current.user?.id !== saved.id) return;
      current.setUser({ ...current.user, locale: saved.locale });
    },
  });
}
