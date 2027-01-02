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

import { lessonLimits } from "../../attendance/lesson-selection";
import { isUncertainClassbookError } from "../../workspace/hooks/useClassbookCommand";
import { classbookQueries } from "../../workspace/queries";
import { useExcuseActions } from "../commands";

type Decision = "approved" | "rejected";

export function useExcuseReview(id: string, onClose: () => void) {
  const { t } = useTranslation("classbook");
  const actions = useExcuseActions();
  const [notes, setNotes] = useState({ approved: "", rejected: "" });
  const [decision, setDecision] = useState<Decision>("approved");
  const note = notes[decision];
  const setNote = (value: string) => {
    if (!locked) setNotes((previous) => ({ ...previous, [decision]: value }));
  };
  const [selection, setSelection] = useState<string[] | null>(null);
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const query = useQuery(classbookQueries.excuseDetail(id));
  const available = query.data?.items.filter((item) => item.can_decide) ?? [];
  const selected = selection ?? available.map((item) => item.item.attendance_record_id);
  const chosen = available.filter((item) => selected.includes(item.item.attendance_record_id));
  const invalid = chosen.length !== selected.length || selected.length > lessonLimits.review;
  const alreadyExcused =
    decision === "approved" && chosen.some((item) => item.attendance.is_excused);
  const baseDirty =
    Object.values(notes).some((value) => value.trim()) ||
    (selection !== null &&
      (selection.length !== available.length ||
        available.some((item) => !selection.includes(item.item.attendance_record_id))));
  const decide = useMutation({
    retry: false,
    onMutate: (payload: { ids: string[]; decision: Decision; note: string }) => {
      setSelection(payload.ids);
      return useAuthStore.getState().sessionVersion;
    },
    mutationFn: async (payload: { ids: string[]; decision: Decision; note: string }) => {
      await actions.decide(id, payload.ids, payload.decision, payload.note);
      return payload.ids;
    },
    onError: (_error, _payload, version) => {
      if (version === useAuthStore.getState().sessionVersion) void query.refetch();
    },
    onSuccess: (result, _payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      setNotes({ approved: "", rejected: "" });
      void refresh();
      if (version !== useAuthStore.getState().sessionVersion) return;
      toast.success(t("excuses.saved", { count: result.length }));
      onClose();
    },
  });
  const uncertain = decide.isError && isUncertainClassbookError(decide.error);
  const locked = decide.isPending || uncertain;
  const dirty = baseDirty || uncertain;
  useUnsavedChanges(dirty);
  return {
    uncertain,
    locked,
    query,
    available,
    chosen,
    selected,
    setSelected: (ids: string[]) => {
      if (!locked) setSelection([...new Set(ids)]);
    },
    decision,
    setDecision: (value: Decision) => {
      if (!locked) setDecision(value);
    },
    note,
    setNote,
    dirty,
    invalid,
    alreadyExcused,
    decide,
    submit: () => {
      if (uncertain && decide.variables && !decide.isPending) {
        decide.mutate(decide.variables);
        return;
      }
      if (
        !query.isSuccess ||
        !selected.length ||
        selected.length > lessonLimits.review ||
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
      if (uncertain)
        return confirm({
          title: t("excuseCommand.closeTitle"),
          description: t("excuseCommand.closeDescription"),
          confirmLabel: t("copy.close"),
          onConfirm: onClose,
        });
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
