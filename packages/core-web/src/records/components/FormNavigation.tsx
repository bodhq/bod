import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";

const ActiveForms = createContext<Map<string, "dirty" | "pending"> | null>(null);

// pro presun mezi castmi formulare, pro odchod pouzij hlidanou navigaci.
export function FormNavigation({ children }: { children: ReactNode }) {
  const [forms] = useState(() => new Map<string, "dirty" | "pending">());
  return <ActiveForms.Provider value={forms}>{children}</ActiveForms.Provider>;
}

export function useFormState(id: string, dirty: boolean, pending: boolean) {
  const forms = useContext(ActiveForms);
  useLayoutEffect(() => {
    if (!forms || (!dirty && !pending)) return;
    forms.set(id, pending ? "pending" : "dirty");
    return () => {
      forms.delete(id);
    };
  }, [forms, id, dirty, pending]);
}

// prepnuti sekce tlacitkem neprochazi pres zachytavani odkazu
export function useFormNavigation(dirty = false) {
  const forms = useContext(ActiveForms);
  const confirm = useConfirm();
  const { t } = useTranslation();
  return (navigate: () => void) => {
    if (!dirty && !forms?.size) return navigate();
    if (forms && [...forms.values()].includes("pending")) return;
    confirm({
      title: t("unsaved.title"),
      description: t("unsaved.description"),
      confirmLabel: t("unsaved.leave"),
      destructive: true,
      onConfirm: navigate,
    });
  };
}
