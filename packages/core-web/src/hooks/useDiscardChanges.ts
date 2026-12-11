import { useCallback } from "react";

import { useTranslation } from "../i18n/runtime";
import { useConfirm } from "../ui/overlays/ConfirmProvider";

// stejne potvrzeni pro tlacitko i Escape; behem zapisu se formular nezavira
export function useDiscardChanges(dirty: boolean, pending: boolean, onDiscard: () => void) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  return useCallback(() => {
    if (pending) return;
    if (!dirty) return onDiscard();
    confirm({
      title: t("records.discardTitle"),
      description: t("records.discardDescription"),
      confirmLabel: t("records.discardAction"),
      destructive: true,
      onConfirm: onDiscard,
    });
  }, [dirty, pending, onDiscard, confirm, t]);
}
