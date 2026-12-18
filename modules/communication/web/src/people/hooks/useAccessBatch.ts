import { toast, useDomainCommand, useTranslation, useUnsavedChanges } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { type AccessChange, previewAccess } from "../api";

export function useAccessBatch(change: AccessChange) {
  const { t } = useTranslation("communication");
  const command = useDomainCommand("communication");
  const [consent, setConsent] = useState("");
  const ids =
    change.target === "channels"
      ? change.rules.filter((rule) => rule.history_access).map((rule) => rule.user_id)
      : change.operation === "add"
        ? change.users
        : [];
  const selection = JSON.stringify([change.target, change.id, ids]);
  const fullHistory = !!ids.length && consent === selection;
  const enabled = !!(change.target === "channels" ? change.rules.length : change.users.length);
  const preview = useQuery({
    queryKey: ["communication", "access-preview", change, fullHistory],
    queryFn: ({ signal }) => previewAccess(change, fullHistory, signal),
    enabled,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const plan = preview.data;
  const ready =
    enabled &&
    plan?.ready &&
    !!plan.count &&
    !preview.isFetching &&
    !preview.isError &&
    !command.isPending;
  useUnsavedChanges(command.isPending);
  return {
    pending: command.isPending,
    checking: preview.isFetching,
    error: preview.error ?? command.error,
    blocker: plan?.blocker,
    count: plan?.count,
    history: ids.length,
    fullHistory,
    allowHistory: (allow: boolean) => {
      setConsent(allow ? selection : "");
      command.reset();
    },
    reset: () => {
      setConsent("");
      command.reset();
    },
    refresh: () => {
      command.reset();
      return preview.refetch();
    },
    ready,
    save: async () => {
      if (!plan || !ready) throw new Error(t("accessChanged"));
      const result = await command.mutateAsync({ path: plan.path, body: plan.body });
      setConsent("");
      toast.success(t("teamBatchSaved", { count: plan.count }));
      return result;
    },
  };
}
