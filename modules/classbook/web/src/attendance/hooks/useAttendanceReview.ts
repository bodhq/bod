import type { AttendanceResolutionBatch, AttendanceReviewRead } from "@bod/api-client/types.gen";

import {
  addDays,
  searchText,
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
import { matchesReviewFilter } from "../attendance-review";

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
  const records = [...(query.data ?? [])].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id),
  );
  const groups = [...new Map(records.map((row) => [row.group_id, row.group_name])).entries()].sort(
    (a, b) => a[1].localeCompare(b[1], "cs"),
  );
  const scoped = records.filter(
    (row) =>
      (!group || row.group_id === group) &&
      searchText(row.student_name).includes(searchText(search)),
  );
  const visible = scoped.filter((row) => matchesReviewFilter(row, filter));
  const students = [...new Map(visible.map((row) => [row.student_id, row.student_name])).entries()]
    .map(([id, name]) => ({ id, name, records: visible.filter((row) => row.student_id === id) }))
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
    scoped,
    visible,
    groups,
    students,
  };
}

export function useAttendanceResolution(
  records: AttendanceReviewRead[],
  onClose: () => void,
  busy = false,
) {
  const { t } = useTranslation("classbook");
  const [selectedRecords, setSelectedRecords] = useState<{ id: string; revision: string }[]>([]);
  const selection = selectedRecords.map((record) => record.id);
  const setSelection = (ids: string[]) =>
    setSelectedRecords((previous) => {
      const existing = new Map(previous.map((record) => [record.id, record]));
      const current = new Map(records.map((record) => [record.id, record.updated_at]));
      return [...new Set(ids)].map(
        (id) => existing.get(id) ?? { id, revision: current.get(id) ?? "" },
      );
    });
  const [reason, setReason] = useState("");
  const [resolution, setResolution] = useState<AttendanceResolutionBatch["resolution"]>("excused");
  const confirm = useConfirm();
  const refresh = useWorkspaceRefresh();
  const chosen = records.filter(
    (row) => selection.includes(row.id) && row.excuse_state !== "pending",
  );
  const invalid =
    chosen.length !== selection.length ||
    selectedRecords.some(
      (selected) =>
        records.find((record) => record.id === selected.id)?.updated_at !== selected.revision,
    );
  const dirty = !!reason.trim() || selection.length > 0;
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
  useUnsavedChanges(dirty && !mutation.isPending);
  const close = () => {
    if (mutation.isPending) return;
    if (!dirty) return onClose();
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
    dirty,
    invalid,
    mutation,
    close,
    submit: () => {
      if (
        !chosen.length ||
        chosen.length > 100 ||
        !reason.trim() ||
        mutation.isPending ||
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
