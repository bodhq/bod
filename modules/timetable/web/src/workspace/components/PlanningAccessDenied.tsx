import {
  Dialog,
  ErrorState,
  refreshAuthUser,
  Stack,
  toast,
  useAuthStore,
  useTranslation,
} from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

export function isPlanningAccessDenied(error: unknown) {
  return (
    error instanceof Error &&
    (("status" in error && error.status === 403) ||
      ("code" in error && error.code === "AUTH_FORBIDDEN"))
  );
}

// pri chybejicim opravneni k planovani, chybu site zobraz oddelene.
export function PlanningAccessDenied({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const client = useQueryClient();
  const [failure, setFailure] = useState<unknown>();
  useEffect(() => {
    // kontrola opravneni musi dobehnout i pri okamzitem zavreni dialogu
    const previous = useAuthStore.getState();
    void refreshAuthUser(client)
      .then(({ applied, user }) => {
        // po zmene prav se puvodni dialog odpoji spolu s pracovnim prostorem
        if (
          applied &&
          user &&
          user.id === previous.user?.id &&
          user.active_role === previous.user.active_role &&
          useAuthStore.getState().sessionVersion !== previous.sessionVersion
        ) {
          toast.error(t("commands.deniedHint"));
        }
      })
      .catch((error: unknown) => setFailure(error));
  }, [client, t]);

  return (
    <Dialog open title={t("commands.denied")} onClose={onClose} showCancel>
      <Stack spacing="compact">
        <p role="alert">{t("commands.deniedHint")}</p>
        {failure != null && <ErrorState error={failure} />}
      </Stack>
    </Dialog>
  );
}
