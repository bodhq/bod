import type { Row } from "@bod/core";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import { textMatcher, useTranslation, workspaceKey } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { weekdays } from "../../../grid/names";
import { generationApi } from "../api";
import { generationChanges, matchesGeneration } from "../review";

export function useGenerationPreview(
  model: ReturnType<typeof useTimetableStudio>,
  runId: string,
  attempt: number,
  finalRevision: string | null,
) {
  const { t } = useTranslation("timetable");
  const query = useQuery({
    queryKey: [
      ...workspaceKey,
      "generation-preview",
      runId,
      model.version.id,
      attempt,
      finalRevision,
      model.data.overview?.revision,
    ],
    queryFn: async ({ signal }) => {
      const preview = await generationApi.preview(runId, signal);
      if (!matchesGeneration(preview, runId, String(model.version.id)))
        throw new Error(t("generator.resultChanged"));
      return preview;
    },
    staleTime: Infinity,
  });
  const [side, setSide] = useState("after");
  const [requestedGroup, setGroupId] = useState(model.groupId);
  const [teacherId, setTeacherId] = useState(model.teacherId);
  const [weekId, setWeekId] = useState(String(model.week?.id ?? ""));
  const [selectedId, setSelectedId] = useState("");
  const overview = side === "before" ? query.data?.before : query.data?.after;
  const week = overview?.cycle_weeks.find((week) => week.id === weekId) ?? overview?.cycle_weeks[0];
  const assignments: Row[] = (overview?.assignments ?? []).map((row) => ({
    ...row,
    id: row.teaching_assignment_id,
  }));
  const groups = query.data?.groups ?? [];
  const groupId =
    requestedGroup && query.isSuccess && !groups.some((group) => group.id === requestedGroup)
      ? (groups[0]?.id ?? "")
      : requestedGroup;
  const scope = new Set(groups.find((group) => group.id === groupId)?.scope_ids ?? [groupId]);
  const name = (id: unknown, collection: string, fallback: string) => {
    if (collection === "teaching_groups")
      return groups.find((group) => group.id === id)?.name ?? fallback;
    if (collection === "users")
      return overview?.assignments.find((row) => row.teacher_id === id)?.teacher_name ?? fallback;
    if (collection === "rooms") {
      const room = overview?.entries.find((row) => row.room_id === id);
      if (room) return room.room_code ?? room.room_name ?? fallback;
    }
    return model.name(id, collection, fallback);
  };
  const visibleAssignments = assignments.filter(
    (row) =>
      (!groupId || scope.has(String(row.group_id))) && (!teacherId || row.teacher_id === teacherId),
  );
  const entries = overview?.entries ?? [];
  const visibleAssignmentIds = new Set(visibleAssignments.map((row) => row.id));
  const visibleEntries = entries.filter(
    (row) => row.cycle_week_id === week?.id && visibleAssignmentIds.has(row.teaching_assignment_id),
  );
  const group = (row: Row) => String(row.group_name ?? t("studio.group"));
  const subject = (row: Row) => String(row.subject_name ?? t("studio.teaching"));
  const selected = visibleEntries.find((entry) => entry.id === selectedId);
  const changes = useMemo(() => (query.data ? generationChanges(query.data) : []), [query.data]);
  const [changeSearch, setChangeSearch] = useState("");
  const matchingChanges = useMemo(() => {
    const data = query.data;
    if (!data || !changeSearch.trim()) return changes;
    const matches = textMatcher(changeSearch, "words");
    const labels = (snapshot: typeof data.before) =>
      new Map(
        snapshot.assignments.map((row) => [
          row.teaching_assignment_id,
          [row.subject_name, row.group_name, row.teacher_name].join(" "),
        ]),
      );
    const beforeLabels = labels(data.before);
    const afterLabels = labels(data.after);
    return changes.filter(({ before, after }) =>
      matches(
        [
          before && beforeLabels.get(before.teaching_assignment_id),
          before?.room_code,
          before?.room_name,
          after && afterLabels.get(after.teaching_assignment_id),
          after?.room_code,
          after?.room_name,
        ].join(" "),
      ),
    );
  }, [changes, changeSearch, query.data]);
  const locate = (id: string, side: "before" | "after" = "after") => {
    const snapshot = query.data?.[side];
    const entry = snapshot?.entries.find((row) => row.id === id);
    if (!entry) return;
    const assignment = snapshot?.assignments.find(
      (row) => row.teaching_assignment_id === entry.teaching_assignment_id,
    );
    setSide(side);
    setWeekId(entry.cycle_week_id);
    setGroupId(assignment?.group_id ?? "");
    setTeacherId("");
    setSelectedId(id);
  };
  const calendar = {
    ...model,
    assignments,
    entries,
    visibleEntries,
    groupId,
    group,
    subject,
    name,
    slots: overview?.time_slots ?? [],
    context: { ...model.context, groups, slots: overview?.time_slots ?? [] },
    days: weekdays().slice(0, entries.some((row) => row.day_of_week > 5) ? 7 : 5),
    writable: false,
    selected: undefined,
    moving: null,
    inspectedId: selectedId,
    setInspectedId: setSelectedId,
  };
  return {
    query,
    groups,
    side,
    setSide,
    groupId,
    setGroupId,
    teacherId,
    setTeacherId,
    week,
    setWeekId,
    overview,
    calendar,
    selected,
    setSelectedId,
    assignments,
    changes,
    changeSearch,
    setChangeSearch,
    matchingChanges,
    locate,
  };
}
