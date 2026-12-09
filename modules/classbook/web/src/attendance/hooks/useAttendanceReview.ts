import type { AttendanceResolutionBatch, AttendanceReviewRead } from "@bod/api-client/types.gen";

import {
  addDays,
  toast,
  today,
  useAuthStore,
  useConfirm,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { getAttendanceReview, resolveAttendance } from "../api";
import { attendancePeriodError } from "../attendance";

export function useAttendanceReview() {
  const [period, setPeriod] = useState(() => ({ from: addDays(today(), -29), to: today() }));
  const [filter, setFilter] = useState("unresolved");
  const [group, setGroup] = useState("");
  const [search, setSearch] = useState("");
  const [student, setStudent] = useState("");
  const rangeError = attendancePeriodError(period.from, period.to);
  const query = useQuery({
    queryKey: [...workspaceKey, "attendance-review", period.from, period.to],
    queryFn: ({ signal }) =>
      getAttendanceReview({ from: period.from, to: addDays(period.to, 1) }, signal),
    enabled: !rangeError,
  });
  const records = query.data ?? [];
  const groups = [...new Map(records.map((row) => [row.group_id, row.group_name])).entries()].sort(
    (a, b) => a[1].localeCompare(b[1], "cs"),
  );
  const scoped = records.filter(
    (row) =>
      (!group || row.group_id === group) &&
      row.student_name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const visible = scoped.filter(
    (row) =>
      filter === "all" ||
      (filter === "unexcused"
        ? row.excuse_state === "unexcused"
        : !["excused", "unexcused"].includes(row.excuse_state)),
  );
  const students = [...new Map(visible.map((row) => [row.student_id, row.student_name])).entries()]
    .map(([id, name]) => ({ id, name, records: scoped.filter((row) => row.student_id === id) }))
    .sort((a, b) => a.name.localeCompare(b.name, "cs"));
  return {
    period,
    setPeriod,
    filter,
    setFilter,
    group,
    setGroup,
    search,
    setSearch,
    student,
    setStudent,
    rangeError,
    query,
    records,
    groups,
    students,
  };
}

export function useAttendanceResolution(records: AttendanceReviewRead[], onClose: () => void) {
  const { t } = useTranslation("classbook");
  const [selection, setSelection] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [resolution, setResolution] = useState<AttendanceResolutionBatch["resolution"]>("excused");
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();
  const chosen = records.filter(
    (row) => selection.includes(row.id) && row.excuse_state !== "pending",
  );
  const mutation = useMutation({
    mutationFn: resolveAttendance,
    onMutate: () => useAuthStore.getState().sessionVersion,
    onSuccess: async (_result, _payload, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      setSelection([]);
      setReason("");
      await refresh();
      if (version === useAuthStore.getState().sessionVersion) toast.success(t("review.saved"));
    },
    onError: async (_error, _payload, version) => {
      if (version === useAuthStore.getState().sessionVersion) await refresh();
    },
  });
  useUnsavedChanges(!!reason.trim() && !mutation.isPending);
  const close = () => {
    if (mutation.isPending) return;
    if (!reason.trim()) return onClose();
    confirm({
      title: t("review.discardTitle"),
      description: t("excuses.discardNote"),
      confirmLabel: t("excuses.discard"),
      destructive: true,
      onConfirm: onClose,
    });
  };
  return {
    selection,
    setSelection,
    reason,
    setReason,
    resolution,
    setResolution,
    chosen,
    mutation,
    close,
    submit: () => {
      if (!chosen.length || chosen.length > 100 || !reason.trim() || mutation.isPending) return;
      mutation.mutate({
        records: chosen.map((row) => ({ id: row.id, expected_updated_at: row.updated_at })),
        resolution,
        reason: reason.trim(),
      });
    },
  };
}
