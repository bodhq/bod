import { useContext, useLayoutEffect } from "react";

import { useTranslation } from "../i18n/runtime";
import { useRouter } from "../routing";
import { type HistoryCheck, HistoryChecks } from "../routing/HistoryGuard";
import { useConfirm } from "../ui/overlays/ConfirmProvider";

type Options = { preserveQuery?: true | readonly string[] };

export function useUnsavedChanges(dirty: boolean, { preserveQuery }: Options = {}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const router = useRouter();
  const checks = useContext(HistoryChecks);
  useLayoutEffect(() => {
    if (!dirty) return;
    const relevantQuery = (search: string) => {
      if (preserveQuery === true) return "";
      if (!preserveQuery) return search;
      const params = new URLSearchParams(search);
      for (const key of preserveQuery) params.delete(key);
      return params.toString();
    };
    const leavesDraft: HistoryCheck = (from, to) =>
      from.pathname !== to.pathname || relevantQuery(from.search) !== relevantQuery(to.search);
    checks?.add(leavesDraft);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const navigate = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      )
        return;
      const url = new URL(anchor.href);
      if (url.origin !== location.origin || !leavesDraft(location, url)) return;
      event.preventDefault();
      event.stopPropagation();
      confirm({
        title: t("unsaved.title"),
        description: t("unsaved.description"),
        confirmLabel: t("unsaved.leave"),
        destructive: true,
        onConfirm: () => router.push(url.pathname + url.search + url.hash),
      });
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", navigate, true);
    return () => {
      checks?.delete(leavesDraft);
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty, confirm, router, t, checks, preserveQuery]);
}
