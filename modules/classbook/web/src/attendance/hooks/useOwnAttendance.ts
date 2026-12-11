import type { ApiError } from "@bod/core";

import {
  toast,
  today,
  useAuthStore,
  useConfirm,
  useQueryValue,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { submitExcuse } from "../../excuses/api";
import { useAttendanceData } from "./useAttendanceData";

interface ExcuseSubmission {
  student: string;
  reason: string;
  ids: string[];
  scope: string;
}

export function useOwnAttendance(onDirtyChange?: (dirty: boolean) => void) {
  const { t } = useTranslation("classbook");
  const data = useAttendanceData(() => ({ from: today(), to: today() }));
  const { user, can, student, period, query, records } = data;
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();
  const [, setView] = useQueryValue("view");
  const owner = `${user?.id}:${student}`;
  const scope = `${owner}:${period.from}:${period.to}`;
  const [draft, setDraft] = useState({ owner: "", reason: "" });
  const [selection, setSelection] = useState<{ scope: string; ids: string[] } | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const reason = draft.owner === owner ? draft.reason : "";
  const dirty = !!reason.trim();
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const eligible = records.filter((record) => record.can_request_excuse);
  const selected = selection?.scope === scope ? selection.ids : eligible.map((record) => record.id);
  const chosen = records.filter((record) => selected.includes(record.id));
  const visible = records.filter(
    (record) => record.can_request_excuse || selected.includes(record.id),
  );
  const invalidSelection =
    selected.length !== chosen.length ||
    chosen.some((record) => !record.can_request_excuse) ||
    conflict === scope;
  const send = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: (payload: ExcuseSubmission) =>
      submitExcuse(payload.student, payload.reason, payload.ids),
    onSuccess: async (_data, _payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      setDraft({ owner: "", reason: "" });
      await refresh();
      if (version !== useAuthStore.getState().sessionVersion) return;
      toast.success(t("excuses.sent"));
      setView("excuses", { student, request: "" });
    },
    onError: async (error: ApiError, payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      if (error.status === 409) {
        setConflict(payload.scope);
        await query.refetch();
      }
    },
  });
  const leave = (action: () => void) => {
    if (send.isPending) return;
    if (!dirty) return action();
    confirm({
      title: t("excuses.discardTitle"),
      description: t("excuses.discardDescription"),
      confirmLabel: t("excuses.discard"),
      destructive: true,
      onConfirm: action,
    });
  };
  return {
    ...data,
    reason,
    dirty,
    setReason: (value: string) => setDraft({ owner, reason: value }),
    setStudent: (id: string) =>
      leave(() => {
        setDraft({ owner: "", reason: "" });
        setSelection(null);
        setConflict(null);
        send.reset();
        data.setStudent(id);
      }),
    setPeriod: (next: typeof period) => {
      if (send.isPending) return;
      send.reset();
      setConflict(null);
      data.setPeriod(next);
    },
    selected,
    setSelected: (ids: string[]) => {
      if (send.isPending) return;
      setSelection({ scope, ids: [...new Set(ids)] });
      setConflict(null);
    },
    visible,
    eligible,
    chosen,
    invalidSelection,
    send,
    cancel: () => leave(() => setView("excuses", { student, request: "" })),
    submit: () => {
      if (
        !reason.trim() ||
        !chosen.length ||
        chosen.length > 100 ||
        data.rangeError ||
        invalidSelection ||
        query.isFetching ||
        send.isPending ||
        !can("attendance.request")
      )
        return;
      const ids = chosen.map((record) => record.id);
      // pri chybe zustane zachovan presny odeslany vyber i po obnoveni dat
      setSelection({ scope, ids });
      send.mutate({ student, reason, ids, scope });
    },
  };
}
