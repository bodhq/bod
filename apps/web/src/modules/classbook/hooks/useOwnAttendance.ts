"use client";

import type { ApiError } from "@/core/api/api-errors";

import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useAuthStore } from "@/core/auth/store";
import { useUnsavedChanges } from "@/core/hooks/useUnsavedChanges";
import { useWorkspaceRefresh } from "@/core/records/hooks";
import { toast } from "@/core/ui/feedback/toast";
import { useConfirm } from "@/core/ui/overlays/ConfirmProvider";
import { submitExcuse } from "@/modules/classbook/api";

import { useAttendanceData } from "./useAttendanceData";

interface ExcuseSubmission {
  student: string;
  reason: string;
  ids: string[];
  scope: string;
}
export function useOwnAttendance(onDirtyChange?: (dirty: boolean) => void) {
  const data = useAttendanceData();
  const { user, can, parent, children, student, studentName, period, rangeError, query, records } =
    data;
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();
  const scope = `${user?.id}:${student}:${period.from}:${period.to}`;
  const [draft, setDraft] = useState({ scope: "", selected: [] as string[], reason: "" });
  const selected = draft.scope === scope ? draft.selected : [];
  const reason = draft.scope === scope ? draft.reason : "";
  const [opened, setOpened] = useState<string | null>(null);
  const [sent, setSent] = useState<{ scope: string; count: number; id: string } | null>(null);
  const [conflicts, setConflicts] = useState<{ scope: string; ids: string[] }>({
    scope: "",
    ids: [],
  });
  const dirty = !!(selected.length || reason.trim());
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const eligible = records.filter((record) => record.can_request_excuse);
  // Retain a selected record if its state changes so the draft can be corrected.
  const visible = records.filter(
    (record) => record.can_request_excuse || selected.includes(record.id),
  );
  const chosen = records.filter((record) => selected.includes(record.id));
  const conflictSelection =
    conflicts.scope === scope &&
    selected.length === conflicts.ids.length &&
    selected.every((id) => conflicts.ids.includes(id));
  const invalidSelection =
    selected.length !== chosen.length ||
    chosen.some((record) => !record.can_request_excuse) ||
    conflictSelection;
  const send = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: (payload: ExcuseSubmission) =>
      submitExcuse(payload.student, payload.reason, payload.ids),
    onSuccess: async (data, payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      setDraft((previous) =>
        previous.scope === payload.scope ? { scope: "", selected: [], reason: "" } : previous,
      );
      setOpened((previous) => (previous === payload.scope ? null : previous));
      setSent({ scope: payload.scope, count: payload.ids.length, id: data.id });
      await refresh();
      if (version === useAuthStore.getState().sessionVersion)
        toast.success("Žádost o omluvení byla odeslána.");
    },
    onError: async (error: ApiError, payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      if (error.status === 409) {
        setConflicts({ scope: payload.scope, ids: payload.ids });
        await query.refetch();
      }
    },
  });
  const navigate = (action: () => void) => {
    if (send.isPending) return;
    const change = () => {
      setDraft({ scope: "", selected: [], reason: "" });
      setOpened(null);
      setConflicts({ scope: "", ids: [] });
      send.reset();
      action();
    };
    if (!dirty) {
      change();
      return;
    }
    confirm({
      title: "Zahodit rozepsanou omluvenku?",
      description: "Změnou dítěte nebo období se zruší výběr absencí a rozepsaný důvod.",
      confirmLabel: "Zahodit změny",
      onConfirm: change,
    });
  };
  return {
    can,
    parent,
    student,
    studentName,
    children,
    setStudent: (id: string) => navigate(() => data.setStudent(id)),
    period,
    rangeError,
    changePeriod: (field: "from" | "to", value: string) =>
      navigate(() => data.changePeriod(field, value)),
    selected,
    setSelected: (ids: string[]) => {
      if (send.isPending) return;
      setDraft({ scope, selected: [...new Set(ids)].slice(0, 100), reason });
    },
    reason,
    setReason: (value: string) => setDraft({ scope, selected, reason: value }),
    query,
    records,
    visible,
    eligible,
    chosen,
    invalidSelection,
    send,
    sentCount: sent?.scope === scope ? sent.count : 0,
    sentRequest: sent?.scope === scope ? sent.id : null,
    dialogOpen: opened === scope,
    openDialog: () => {
      if (!chosen.length || invalidSelection || query.isFetching || send.isPending) return;
      send.reset();
      setOpened(scope);
    },
    closeDialog: () => {
      if (!send.isPending) setOpened(null);
    },
    submit: () => {
      if (
        !reason.trim() ||
        !chosen.length ||
        chosen.length > 100 ||
        invalidSelection ||
        query.isFetching ||
        send.isPending ||
        !can("attendance.request")
      )
        return;
      send.mutate({ student, reason, ids: chosen.map((record) => record.id), scope });
    },
  };
}
