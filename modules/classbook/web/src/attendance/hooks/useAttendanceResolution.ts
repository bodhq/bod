import type { AttendanceResolutionBatch, AttendanceReviewRead } from "@bod/api-client/types.gen";
import type { ApiError } from "@bod/core";

import {
  addDays,
  schoolDay,
  toast,
  useAuthStore,
  useConfirm,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { isUncertainClassbookError } from "../../workspace/hooks/useClassbookCommand";
import { getAttendanceReview, resolveAttendance } from "../api";
import { canResolve } from "../attendance-review";
import { lessonLimits } from "../lesson-selection";

export function useAttendanceResolution(
  records: AttendanceReviewRead[],
  onClose: () => void,
  busy = false,
) {
  const { t } = useTranslation("classbook");
  const session = useRef(useAuthStore.getState().sessionVersion).current;
  const [selectedRecords, setSelectedRecords] = useState<{ id: string; revision: string }[]>([]);
  const [reason, changeReason] = useState("");
  const [resolution, changeResolution] =
    useState<AttendanceResolutionBatch["resolution"]>("excused");
  const [original, setOriginal] = useState<{
    payload: AttendanceResolutionBatch;
    rows: AttendanceReviewRead[];
  } | null>(null);
  const attempt = useRef<{
    payload: AttendanceResolutionBatch;
    rows: AttendanceReviewRead[];
  } | null>(null);
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();
  const selection = selectedRecords.map((row) => row.id);
  const chosen = records.filter((row) => selection.includes(row.id) && canResolve(row));
  const invalid =
    chosen.length !== selection.length ||
    selectedRecords.some(
      (row) => records.find((record) => record.id === row.id)?.updated_at !== row.revision,
    );
  const checkSession = () => {
    if (session !== useAuthStore.getState().sessionVersion)
      throw new Error(t("administration.sessionChanged"));
  };
  const finished = (observed = false) => {
    reset();
    void refresh();
    toast.success(t(observed ? "deadline.verifiedResult" : "review.saved"));
    onClose();
  };
  const mutation = useMutation({
    retry: false,
    mutationFn: async (payload: AttendanceResolutionBatch) => {
      checkSession();
      const result = await resolveAttendance(payload);
      checkSession();
      return result;
    },
    onMutate: (payload) => {
      attempt.current = { payload, rows: chosen };
    },
    onSuccess: () => finished(),
    onError: (error: ApiError, payload) => {
      if (session !== useAuthStore.getState().sessionVersion) return;
      if (isUncertainClassbookError(error))
        setOriginal(attempt.current ?? { payload, rows: chosen });
      else void refresh();
    },
  });
  const verification = useMutation({
    retry: false,
    mutationFn: async () => {
      checkSession();
      if (!original) return false;
      const days = original.rows.map((row) => schoolDay(row.starts_at)).sort();
      const from = days[0],
        last = days.at(-1);
      if (!from || !last) throw new Error(t("deadline.unavailableResult"));
      const current = await getAttendanceReview({ from, to: addDays(last, 1) });
      checkSession();
      const rows = original.payload.records.map((selected) =>
        current.find((row) => row.id === selected.id),
      );
      if (rows.some((row) => !row)) throw new Error(t("deadline.unavailableResult"));
      const matches = rows.every(
        (row) =>
          row &&
          row.excuse_reason === original.payload.reason &&
          (original.payload.resolution === "excused"
            ? row.is_excused && !row.unexcused_at
            : original.payload.resolution === "unexcused"
              ? !row.is_excused && !!row.unexcused_at
              : !row.is_excused && !row.unexcused_at),
      );
      if (matches) return "matched";
      const unchanged = rows.every(
        (row, i) => row?.updated_at === original.payload.records[i]?.expected_updated_at,
      );
      if (!unchanged) throw new Error(t("deadline.changedResult"));
      await resolveAttendance(original.payload);
      checkSession();
      return "written";
    },
    onSuccess: (saved) => {
      if (saved) finished(saved === "matched");
    },
  });
  const uncertain = !!original;
  const pending = mutation.isPending || verification.isPending;
  const locked = pending || uncertain;
  const dirty = selection.length > 0 || !!reason.trim() || uncertain;
  function reset() {
    setSelectedRecords([]);
    changeReason("");
    changeResolution("excused");
    setOriginal(null);
    attempt.current = null;
    mutation.reset();
    verification.reset();
  }
  useUnsavedChanges(dirty);
  return {
    records: original?.rows ?? records,
    selection,
    reason,
    resolution,
    chosen,
    invalid,
    dirty,
    mutation,
    verification,
    pending,
    locked,
    uncertain,
    canDecide: records.some(canResolve),
    setSelection: (ids: string[]) => {
      if (locked) return;
      const existing = new Map(selectedRecords.map((row) => [row.id, row]));
      setSelectedRecords(
        [...new Set(ids)].map(
          (id) =>
            existing.get(id) ?? {
              id,
              revision: records.find((row) => row.id === id)?.updated_at ?? "",
            },
        ),
      );
    },
    setReason: (value: string) => {
      if (!locked) changeReason(value);
    },
    setResolution: (value: AttendanceResolutionBatch["resolution"]) => {
      if (!locked) changeResolution(value);
    },
    close: (next: () => void = onClose) => {
      if (pending) return;
      const leave = () => {
        reset();
        next();
      };
      if (!dirty) return leave();
      confirm({
        title: t(uncertain ? "excuseCommand.closeTitle" : "review.discardTitle"),
        description: t(uncertain ? "excuseCommand.closeDescription" : "excuses.discardNote"),
        confirmLabel: t(uncertain ? "copy.close" : "excuses.discard"),
        destructive: !uncertain,
        onConfirm: leave,
      });
    },
    submit: () => {
      if (uncertain) {
        if (!pending) verification.mutate();
        return;
      }
      if (
        !chosen.length ||
        chosen.length > lessonLimits.resolution ||
        !reason.trim() ||
        pending ||
        busy ||
        invalid
      )
        return;
      mutation.mutate({
        records: chosen.map((row) => ({ id: row.id, expected_updated_at: row.updated_at })),
        resolution,
        reason: reason.trim(),
      });
    },
  };
}
