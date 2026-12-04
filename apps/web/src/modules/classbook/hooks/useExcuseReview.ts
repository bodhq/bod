"use client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useAuthStore } from "@/core/auth/store";
import { useUnsavedChanges } from "@/core/hooks/useUnsavedChanges";
import { useWorkspaceRefresh } from "@/core/records/hooks";
import { toast } from "@/core/ui/feedback/toast";
import { useConfirm } from "@/core/ui/overlays/ConfirmProvider";
import { classbookQueries } from "@/modules/classbook/queries";

import { decideExcuse } from "../api";

type Decision = "approved" | "rejected";
interface Outcome {
  saved: string[];
  requested: number;
  error?: unknown;
}

export function useExcuseReview(id: string, onClose: () => void) {
  const [note, setNote] = useState("");
  const [decision, setDecision] = useState<Decision>("approved");
  const [selected, setSelected] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  useUnsavedChanges(!!note.trim() || !!selected.length);
  const query = useQuery(classbookQueries.excuseDetail(id));
  const available = query.data?.items.filter((item) => item.can_decide) ?? [];
  const chosen = available.filter((item) => selected.includes(item.item.attendance_record_id));
  const invalid = chosen.length !== selected.length;
  const alreadyExcused =
    decision === "approved" && chosen.some((item) => item.attendance.is_excused);
  const decide = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: async (payload: {
      ids: string[];
      decision: Decision;
      note: string;
    }): Promise<Outcome> => {
      const version = useAuthStore.getState().sessionVersion;
      const saved: string[] = [];
      // The public API decides one item per request. Preserve partial progress explicitly.
      for (const recordId of payload.ids) {
        if (version !== useAuthStore.getState().sessionVersion)
          return { saved, requested: payload.ids.length };
        try {
          await decideExcuse(id, recordId, payload.decision, payload.note);
          saved.push(recordId);
          if (version === useAuthStore.getState().sessionVersion)
            setProgress({ completed: saved.length, total: payload.ids.length });
        } catch (error) {
          return { saved, requested: payload.ids.length, error };
        }
      }
      return { saved, requested: payload.ids.length };
    },
    onSuccess: async (result, _payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      setOutcome(result);
      setSelected((previous) => previous.filter((recordId) => !result.saved.includes(recordId)));
      if (!result.error) setNote("");
      await refresh();
      if (version !== useAuthStore.getState().sessionVersion) return;
      if (!result.error) toast.success(`Počet vyřízených hodin: ${result.saved.length}.`);
    },
  });
  const submit = () => {
    if (
      !selected.length ||
      invalid ||
      alreadyExcused ||
      query.isFetching ||
      decide.isPending ||
      (decision === "rejected" && !note.trim())
    )
      return;
    setOutcome(null);
    setProgress({ completed: 0, total: selected.length });
    decide.mutate({ ids: [...selected], decision, note: note.trim() });
  };
  const close = () => {
    if (decide.isPending) return;
    if (!note.trim() && !selected.length) return onClose();
    confirm({
      title: "Zavřít rozepsané rozhodnutí?",
      description:
        "Výběr hodin a neuložená poznámka se zahodí. Již uložená rozhodnutí zůstanou zachovaná.",
      confirmLabel: "Zahodit změny",
      onConfirm: onClose,
    });
  };
  return {
    query,
    available,
    chosen,
    selected,
    setSelected,
    decision,
    setDecision,
    note,
    setNote,
    outcome,
    progress,
    invalid,
    alreadyExcused,
    decide,
    submit,
    close,
  };
}
