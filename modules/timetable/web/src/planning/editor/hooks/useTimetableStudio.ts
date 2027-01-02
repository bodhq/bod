import type {
  AssignmentWeekPlacement,
  VersionDiagnostics,
  VersionOverview,
} from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

import {
  i18n as moduleI18n,
  rowLabel,
  searchText,
  shortId,
  useConfirm,
  useTranslation as useModuleTranslation,
  usePermissions,
  useQueryValue,
  useRecordCatalog,
  useRecordScope,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { groupScopeIds } from "@bod/school";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { weekdays } from "../../../grid/names";
import { usePlanningData } from "../../../workspace/hooks/usePlanningData";
import { getVersionDiagnostics } from "../../analysis/api";
import { additionalFindings } from "../../analysis/findings";
import { getPlanningPriorities } from "../../preferences/api";
import { useVersionOverview } from "../../versions/hooks/useVersionOverview";
import { versionQueries } from "../../versions/queries";
import { weekProgress } from "../model";
import { placementReplacements } from "../placements";
import { type PlanningContext, placementIssues } from "../validation";

type PlacementEditor = {
  initial: Row;
  existing?: Row;
  revision: string;
  entries: Row[];
};

export function useTimetableStudio({
  planId,
  version: requestedVersion,
  diagnosticsEnabled = false,
}: {
  planId: string;
  version: Row;
  diagnosticsEnabled?: boolean;
}) {
  useModuleTranslation("timetable");
  const data = useVersionOverview(String(requestedVersion.id ?? ""), planId);
  const version = data.overview?.version ?? requestedVersion;
  const planning = usePlanningData({
    collections: [
      "teaching_groups",
      "group_divisions",
      "teaching_group_memberships",
      "class_enrollments",
      "rooms",
      "room_types",
      "teaching_block_members",
      "teaching_blocks",
    ],
    includeDirectory: false,
  });
  const scope = useRecordScope();
  const { getResource, workflows } = useRecordCatalog();
  const resource = getResource("timetable_entries");
  const can = usePermissions();
  const queryClient = useQueryClient();
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  const canDiagnose = can("timetable.edit");
  const [editingVersion, setEditingVersion] = useState(false);
  const [weekend, setWeekend] = useState(false);
  const [weekId, setWeekId] = useQueryValue("cycleWeek");
  const [requestedGroup, setRequestedGroup] = useQueryValue("group");
  const [teacherId, setTeacherId] = useQueryValue("teacher");
  const [assignmentId, setAssignmentId] = useState("");
  const [search, setSearchQuery] = useQueryValue("lessonSearch");
  const setSearch = (value: string) => setSearchQuery(value, {}, { replace: true });
  const [remainingOnly, setRemainingOnly] = useState(true);
  const [roomId, setRoomId] = useQueryValue("room");
  const [preferredTime, setPreferredTime] = useState("");
  const [inspectedId, setInspectedId] = useQueryValue("placement");
  const [editor, setEditorState] = useState<PlacementEditor | null>(null);
  const [placementDraft, setPlacementDraft] = useState<{
    revision: string;
    replacements: AssignmentWeekPlacement[];
    origin?: PlacementEditor;
  } | null>(null);
  const [recommendations, setRecommendations] = useState(false);
  const [moving, setMoving] = useState<Row | null>(null);
  const clearSelection = () => {
    setMoving(null);
    setAssignmentId("");
    setPreferredTime("");
  };
  const [workflowId, setWorkflowId] = useState("");
  const [showChecks, setShowChecks] = useState(false);
  const writable = version.status === "draft" && !!data.overview?.editable && can("timetable.edit");
  const diagnostics = useQuery({
    queryKey: [...workspaceKey, "version-diagnostics", version.id, data.overview?.revision],
    queryFn: ({ signal }) => getVersionDiagnostics(String(version.id), signal),
    enabled: canDiagnose && (diagnosticsEnabled || showChecks),
  });
  const publication = diagnostics.data?.publication;
  const priorities = useQuery({
    queryKey: [...workspaceKey, "planning-priorities", version.id],
    queryFn: ({ signal }) => getPlanningPriorities(String(version.id), signal),
    enabled: writable,
  });
  const weeks = data.weeks
    .filter((row) => row.teaching_plan_id === planId)
    .sort((a, b) => Number(a.position) - Number(b.position));
  const week = weeks.find((row) => row.id === weekId) ?? weeks[0];
  const assignments = data.assignments.filter((row) => row.teaching_plan_id === planId);
  const entries = data.entries.filter((row) => row.timetable_version_id === version.id);
  const slots = data.slots
    .filter((row) => row.time_grid_id === version.time_grid_id)
    .sort((a, b) => Number(a.position) - Number(b.position));
  const context: PlanningContext = {
    versionId: String(version.id),
    slots,
    groups: planning.rows("teaching_groups"),
    memberships: planning.rows("teaching_group_memberships"),
    enrollments: planning.rows("class_enrollments"),
    rooms: planning.rows("rooms"),
    from: String(version.valid_from ?? scope?.interval.start ?? "0000-01-01"),
    to: String(version.valid_to ?? scope?.interval.end ?? "9999-12-31"),
    membershipAvailable: planning.membershipAvailable,
  };
  const name = (id: unknown, collection: string, fallback: string) => {
    const label = data.names[collection]?.[String(id)];
    if (label) return label;
    const row = (collection === "teaching_cycle_weeks" ? weeks : planning.rows(collection)).find(
      (item) => (item.id ?? item.code) === id,
    );
    return row
      ? collection === "rooms" && row.code
        ? String(row.code)
        : rowLabel(row)
      : `${fallback} ${shortId(id)}`;
  };
  const subject = (row: Row) =>
    name(row.subject_id, "subjects", moduleI18n.t("timetable:copy.subject"));
  const group = (row: Row) =>
    name(row.group_id, "teaching_groups", moduleI18n.t("timetable:copy.group"));
  const label = (row: Row) => `${subject(row)}, ${group(row)}`;
  const assignedGroups = new Set(assignments.map((row) => String(row.group_id)));
  const divisions = planning.rows("group_divisions");
  const classGroups = context.groups.filter(
    (group) =>
      group.source_class_id &&
      [...groupScopeIds(String(group.id), context, divisions)].some((id) => assignedGroups.has(id)),
  );
  const classGroupIds = new Set(classGroups.map((group) => String(group.id)));
  const availableGroups = new Set([...classGroupIds, ...assignedGroups]);
  if (
    requestedGroup &&
    context.groups.some(
      (row) => row.id === requestedGroup && row.school_year_id === scope?.defaults.school_year_id,
    )
  )
    availableGroups.add(requestedGroup);
  const groups = [...availableGroups].sort(
    (a, b) =>
      Number(classGroupIds.has(b)) - Number(classGroupIds.has(a)) ||
      name(a, "teaching_groups", "").localeCompare(
        name(b, "teaching_groups", ""),
        moduleI18n.resolvedLanguage,
        { numeric: true },
      ),
  );
  const teachers = [...new Set(assignments.map((row) => String(row.teacher_id)))].sort((a, b) =>
    name(a, "users", "").localeCompare(name(b, "users", ""), moduleI18n.resolvedLanguage, {
      numeric: true,
    }),
  );
  const groupId =
    requestedGroup === "all"
      ? ""
      : groups.includes(requestedGroup)
        ? requestedGroup
        : teacherId
          ? ""
          : (groups[0] ?? "");
  const setGroupId = (value: string) => setRequestedGroup(value || "all");
  const changeScope = (next: { group?: string; teacher?: string; cycleWeek?: string }) => {
    clearSelection();
    setRequestedGroup((next.group ?? groupId) || "all", {
      teacher: next.teacher ?? teacherId,
      cycleWeek: next.cycleWeek ?? weekId,
      lessonSearch: "",
      placement: "",
      room: "",
    });
  };
  const resetFilters = () => {
    setWeekend(false);
    changeScope({ group: "all", teacher: "" });
  };
  const scopeGroups = groupScopeIds(groupId, context, divisions);
  const visibleAssignments = assignments.filter(
    (row) =>
      (!groupId || scopeGroups.has(String(row.group_id))) &&
      (!teacherId || row.teacher_id === teacherId),
  );
  const visibleIds = new Set(visibleAssignments.map((row) => row.id));
  const visibleEntries = entries.filter(
    (row) => row.cycle_week_id === week?.id && visibleIds.has(String(row.teaching_assignment_id)),
  );
  const days = weekdays().slice(
    0,
    weekend || visibleEntries.some((row) => Number(row.day_of_week) > 5) ? 7 : 5,
  );
  const selected = assignments.find(
    (row) => row.id === (moving?.teaching_assignment_id ?? assignmentId),
  );
  const inspected = entries.find((row) => row.id === inspectedId);
  const inspectedAssignment = assignments.find(
    (row) => row.id === inspected?.teaching_assignment_id,
  );
  const checked = visibleEntries.map((row) => ({
    row,
    issues: placementIssues(row, entries, assignments, context),
  }));
  const conflicts = checked.filter((item) => item.issues.length);
  const progressFor = weekProgress(week?.id, data.workloads);
  const progress = visibleAssignments.map((row) => progressFor(row.id));
  const placed = progress.reduce((sum, row) => sum + row.placed, 0);
  const required = progress.reduce((sum, row) => sum + (row.required ?? 0), 0);
  const missingLoads = visibleAssignments.filter((row) => progressFor(row.id).required === null);
  const excessEntries = visibleEntries.filter(
    (row) => (progressFor(row.teaching_assignment_id).remaining ?? 0) < 0,
  );
  const remaining = progress.reduce((sum, row) => sum + Math.max(0, row.remaining ?? 0), 0);
  const excess = progress.reduce((sum, row) => sum + Math.max(0, -(row.remaining ?? 0)), 0);
  const unset = missingLoads.length;
  const noPendingPeriods = remainingOnly && !search.trim() && remaining === 0;
  const priorityRank = new Map(
    (priorities.data ?? []).map((item) => [item.teaching_assignment_id, item.rank]),
  );
  const backlog = visibleAssignments
    .filter((row) =>
      searchText(`${label(row)} ${name(row.teacher_id, "users", "")}`).includes(searchText(search)),
    )
    .filter((row) => {
      const item = progressFor(row.id);
      return !remainingOnly || (item.remaining ?? 0) > 0;
    })
    .sort((a, b) => {
      const left = progressFor(a.id),
        right = progressFor(b.id);
      const completed = Number((left.remaining ?? 0) <= 0) - Number((right.remaining ?? 0) <= 0);
      if (completed) return completed;
      return (
        (priorityRank.get(String(a.id)) ?? Number.MAX_SAFE_INTEGER) -
        (priorityRank.get(String(b.id)) ?? Number.MAX_SAFE_INTEGER)
      );
    });
  const setEditor = (value: { initial: Row; existing?: Row } | null) =>
    setEditorState(
      value ? { ...value, revision: data.overview?.revision ?? "", entries: [...entries] } : null,
    );
  const reviewRows = (
    changed: Row[],
    removed: string[] = [],
    revision = data.overview?.revision ?? "",
    source: Row[] = entries,
    origin?: Pick<PlacementEditor, "existing" | "initial">,
  ) => {
    const draft = {
      revision,
      origin: origin && { ...origin, revision, entries: source },
      replacements: placementReplacements(
        source,
        changed,
        removed,
        planning.rows("teaching_block_members"),
      ),
    };
    setPlacementDraft(draft);
    return draft;
  };
  const reviewPlacement = (
    initial: Row,
    rows: Row[],
    existing?: Row,
    snapshot?: PlacementEditor,
  ) => {
    reviewRows(rows, [], snapshot?.revision, snapshot?.entries, { initial, existing });
    if (!existing) {
      setRoomId(String(initial.room_id ?? ""));
      setAssignmentId(String(initial.teaching_assignment_id));
    }
    setEditorState(null);
  };
  const revisePlacement = placementDraft?.origin
    ? () => {
        setEditorState(placementDraft.origin ?? null);
        setPlacementDraft(null);
      }
    : undefined;
  const candidate = (day: number, slot: string): Row => ({
    ...(moving ?? {}),
    id: moving?.id ?? "__preview__",
    timetable_version_id: version.id,
    cycle_week_id: week?.id,
    teaching_assignment_id: selected?.id,
    day_of_week: day,
    time_slot_id: slot,
    room_id: moving ? (moving.room_id ?? null) : selected ? roomId || null : null,
    is_locked: moving?.is_locked ?? false,
  });
  const place = (day: number, slot: string) => {
    if (!writable || !week) return;
    const initial = candidate(day, slot);
    setEditor({
      initial: { ...initial, teaching_assignment_id: selected?.id ?? "" },
      existing: moving ?? undefined,
    });
  };
  const additionalDiagnostics = additionalFindings(
    diagnostics.data?.issues ?? [],
    version.status === "published" ? [] : (publication?.issues ?? []),
  );
  const readyForPublication = (result: VersionDiagnostics) =>
    result.timetable_version_id === version.id &&
    result.revision === data.overview?.revision &&
    result.publication.can_publish &&
    result.publication.issues.length === 0 &&
    !result.issues.some((issue) => issue.severity === "error");
  const publicationReady =
    writable &&
    !!version.valid_from &&
    diagnostics.isSuccess &&
    !diagnostics.isFetching &&
    readyForPublication(diagnostics.data);
  const check = async () => {
    const result = await diagnostics.refetch();
    const current = queryClient.getQueryData<VersionOverview>(
      versionQueries.overview(String(version.id)).queryKey,
    );
    if (result.data && result.data.revision !== current?.revision) await data.retry();
    return result;
  };
  const publish = async () => {
    setShowChecks(true);
    if (!writable || !version.valid_from || !can("timetable.publish")) return;
    const result = await check();
    const current = queryClient.getQueryData<VersionOverview>(
      versionQueries.overview(String(version.id)).queryKey,
    );
    if (
      result.isSuccess &&
      current?.revision === data.overview?.revision &&
      readyForPublication(result.data)
    )
      setWorkflowId("publish");
  };
  return {
    additionalDiagnostics,
    placementDraft,
    setPlacementDraft,
    recommendations,
    setRecommendations,
    reviewRows,
    reviewPlacement,
    revisePlacement,
    data,
    version,
    planning,
    scope,
    getResource,
    workflows,
    resource,
    can,
    refresh,
    confirm,
    editingVersion,
    setEditingVersion,
    weekend,
    setWeekend,
    setWeekId,
    groupId,
    setGroupId,
    teacherId,
    setTeacherId,
    setAssignmentId,
    clearSelection,
    search,
    setSearch,
    remainingOnly,
    setRemainingOnly,
    roomId,
    setRoomId,
    preferredTime,
    setPreferredTime,
    inspectedId,
    setInspectedId,
    editor,
    setEditor,
    moving,
    setMoving,
    workflowId,
    setWorkflowId,
    showChecks,
    setShowChecks,
    writable,
    weeks,
    week,
    assignments,
    visibleAssignments,
    changeScope,
    resetFilters,
    missingLoads,
    excessEntries,
    progressFor,
    placed,
    required,
    entries,
    slots,
    context,
    name,
    subject,
    group,
    label,
    groups,
    teachers,
    visibleEntries,
    days,
    selected,
    inspected,
    inspectedAssignment,
    checked,
    conflicts,
    remaining,
    excess,
    unset,
    check,
    publicationReady,
    publication,
    diagnostics,
    canDiagnose,
    priorities,
    backlog,
    noPendingPeriods,
    candidate,
    place,
    publish,
  };
}
