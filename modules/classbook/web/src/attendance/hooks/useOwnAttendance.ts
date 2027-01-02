import type { ApiError } from "@bod/core";

import {
  isSchoolDate,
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
import { useEffect, useMemo, useState } from "react";

import { useExcuseActions } from "../../excuses/commands";
import { isUncertainClassbookError } from "../../workspace/hooks/useClassbookCommand";
import { lessonLimits } from "../lesson-selection";
import { useAttendanceData } from "./useAttendanceData";

interface ExcuseSubmission {
  student: string;
  reason: string;
  ids: string[];
  scope: string;
}

export function useOwnAttendance(onDirtyChange?: (dirty: boolean) => void) {
  const { t } = useTranslation("classbook");
  const [requestedDay] = useQueryValue("absenceDay");
  const data = useAttendanceData(() => {
    const day = isSchoolDate(requestedDay) ? requestedDay : today();
    return { from: day, to: day };
  });
  const { user, can, student, period, query, records } = data;
  const confirm = useConfirm();
  const actions = useExcuseActions();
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
  const { eligible, selected, chosen, visible } = useMemo(() => {
    const eligible = records.filter((record) => record.can_request_excuse);
    const selected =
      selection?.scope === scope ? selection.ids : eligible.map((record) => record.id);
    const ids = new Set(selected);
    return {
      eligible,
      selected,
      chosen: records.filter((record) => ids.has(record.id)),
      visible: records.filter((record) => record.can_request_excuse || ids.has(record.id)),
    };
  }, [records, selection, scope]);
  const invalidSelection =
    selected.length !== chosen.length ||
    chosen.some((record) => !record.can_request_excuse) ||
    conflict === scope;
  const send = useMutation({
    retry: false,
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: (payload: ExcuseSubmission) =>
      actions.submit(payload.student, payload.reason, payload.ids),
    onSuccess: (result, payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      setDraft({ owner: "", reason: "" });
      void refresh();
      if (version !== useAuthStore.getState().sessionVersion) return;
      toast.success(t("excuses.sent"));
      setView("excuses", { student: payload.student, request: result.id, absenceDay: "" });
    },
    onError: (error: ApiError, payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      if (error.status === 403 && data.parent) void data.children.refetch();
      if (error.status === 409) setConflict(payload.scope);
      if (error.status === 409 || isUncertainClassbookError(error)) void query.refetch();
    },
  });
  const uncertain = send.isError && isUncertainClassbookError(send.error);
  const locked = send.isPending || uncertain;
  const leave = (action: () => void) => {
    if (send.isPending) return;
    if (uncertain)
      return confirm({
        title: t("excuseCommand.closeTitle"),
        description: t("excuseCommand.closeDescription"),
        confirmLabel: t("copy.close"),
        onConfirm: action,
      });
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
    uncertain,
    locked,
    setReason: (value: string) => {
      if (!locked) setDraft({ owner, reason: value });
    },
    setStudent: (id: string) =>
      !locked &&
      leave(() => {
        setDraft({ owner: "", reason: "" });
        setSelection(null);
        setConflict(null);
        send.reset();
        data.setStudent(id);
      }),
    setPeriod: (next: typeof period) => {
      if (locked) return;
      send.reset();
      setConflict(null);
      data.setPeriod(next);
    },
    selected,
    setSelected: (ids: string[]) => {
      if (locked) return;
      setSelection({ scope, ids: [...new Set(ids)] });
      setConflict(null);
    },
    visible,
    eligible,
    chosen,
    invalidSelection,
    send,
    cancel: () => leave(() => setView("excuses", { student, request: "", absenceDay: "" })),
    submit: () => {
      if (!student || (data.parent && data.children.isFetching)) return;
      if (uncertain && send.variables?.scope === scope && !send.isPending) {
        send.mutate(send.variables);
        return;
      }
      if (
        uncertain ||
        !reason.trim() ||
        !chosen.length ||
        chosen.length > lessonLimits.request ||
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
