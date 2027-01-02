import { useTranslation } from "@bod/core";
import { useRef, useState } from "react";

import { printPermanentTimetable } from "../print-permanent";

export function useTimetablePrint(title: string, ready: boolean) {
  const { t } = useTranslation("timetable");
  const content = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const print = async () => {
    if (!content.current || !ready || pending) return;
    setPending(true);
    setError(null);
    try {
      if (!(await printPermanentTimetable(content.current, title)))
        setError(new Error(t("export.popupBlocked")));
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  };
  return { content, pending, error, print, clearError: () => setError(null) };
}
