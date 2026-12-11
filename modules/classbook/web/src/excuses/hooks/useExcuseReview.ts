import {
  toast,
  useAuthStore,
  useConfirm,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { classbookQueries } from "../../workspace/queries";
import { decideExcuse } from "../api";

type Decision = "approved" | "rejected";

export function useExcuseReview(id: string, onClose: () => void) {
  const { t } = useTranslation("classbook");
  const [notes, setNotes] = useState({ approved: "", rejected: "" });
  const [decision, setDecision] = useState<Decision>("approved");
  const note = notes[decision];
  const setNote = (value: string) => setNotes((previous) => ({ ...previous, [decision]: value }));
  const [selection, setSelection] = useState<string[] | null>(null);
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const query = useQuery(classbookQueries.excuseDetail(id));
  const available = query.data?.items.filter((item) => item.can_decide) ?? [];
  const selected = selection ?? available.map((item) => item.item.attendance_record_id);
  const chosen = available.filter((item) => selected.includes(item.item.attendance_record_id));
  const invalid = chosen.length !== selected.length || selected.length > 100;
  const alreadyExcused =
    decision === "approved" && chosen.some((item) => item.attendance.is_excused);
  const dirty =
    Object.values(notes).some((value) => value.trim()) ||
    (selection !== null &&
      (selection.length !== available.length ||
        available.some((item) => !selection.includes(item.item.attendance_record_id))));
  useUnsavedChanges(dirty);
  const decide = useMutation({
    onMutate: (payload: { ids: string[]; decision: Decision; note: string }) => {
      setSelection(payload.ids);
      return useAuthStore.getState().sessionVersion;
    },
    mutationFn: async (payload: { ids: string[]; decision: Decision; note: string }) => {
      await decideExcuse(id, payload.ids, payload.decision, payload.note);
      return payload.ids;
    },
    onError: async (_error, _payload, version) => {
      if (version === useAuthStore.getState().sessionVersion) await query.refetch();
    },
    onSuccess: async (result, _payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      setNotes({ approved: "", rejected: "" });
      await refresh();
      if (version !== useAuthStore.getState().sessionVersion) return;
      toast.success(t("excuses.saved", { count: result.length }));
      onClose();
    },
  });
  return {
    query,
    available,
    chosen,
    selected,
    setSelected: (ids: string[]) => {
      if (!decide.isPending) setSelection([...new Set(ids)]);
    },
    decision,
    setDecision: (value: Decision) => {
      if (!decide.isPending) setDecision(value);
    },
    note,
    setNote,
    dirty,
    invalid,
    alreadyExcused,
    decide,
    submit: () => {
      if (
        !query.isSuccess ||
        !selected.length ||
        selected.length > 100 ||
        invalid ||
        alreadyExcused ||
        query.isFetching ||
        decide.isPending ||
        (decision === "rejected" && !note.trim())
      )
        return;
      decide.mutate({ ids: [...selected], decision, note: note.trim() });
    },
    close: () => {
      if (decide.isPending) return;
      if (!dirty) return onClose();
      confirm({
        title: t("excuses.closeDecision"),
        description: t("excuses.discardNote"),
        confirmLabel: t("excuses.discard"),
        destructive: true,
        onConfirm: onClose,
      });
    },
  };
}
