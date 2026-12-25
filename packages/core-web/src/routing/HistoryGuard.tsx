import { createContext, type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { useBlocker } from "react-router";

import { useTranslation } from "../i18n/runtime";
import { useConfirm } from "../ui/overlays/ConfirmProvider";

type Destination = Pick<Location, "pathname" | "search">;
export type HistoryCheck = (from: Destination, to: Destination) => boolean;

export const HistoryChecks = createContext<Set<HistoryCheck> | null>(null);

export function HistoryGuard({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [checks] = useState(() => new Set<HistoryCheck>());
  // jeden blocker pro vsechny editory, tlacitka a odkazy uz maji vlastni potvrzeni
  const blocker = useBlocker(({ historyAction, currentLocation, nextLocation }) => {
    if (historyAction !== "POP") return false;
    for (const check of checks) {
      if (check(currentLocation, nextLocation)) return true;
    }
    return false;
  });
  const ask = useEffectEvent(() => {
    if (blocker.state !== "blocked") return;
    confirm({
      title: t("unsaved.title"),
      description: t("unsaved.description"),
      confirmLabel: t("unsaved.leave"),
      destructive: true,
      onConfirm: blocker.proceed,
      onCancel: blocker.reset,
    });
  });
  useEffect(() => {
    if (blocker.state === "blocked") ask();
  }, [blocker.state]);
  return <HistoryChecks.Provider value={checks}>{children}</HistoryChecks.Provider>;
}
