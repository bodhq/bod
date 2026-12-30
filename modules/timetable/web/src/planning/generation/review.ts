import type {
  GenerationPreview,
  GenerationResult,
  TimetableIssue,
} from "@bod/api-client/types.gen";

import { isPreferenceFinding } from "../analysis/findings";

type Entry = GenerationPreview["before"]["entries"][number];

export type PlacementDifference = {
  kind: "changed" | "removed" | "added";
  before?: Entry;
  after?: Entry;
};

export function comparisonIssue(preview: GenerationPreview) {
  const complete = (overview: GenerationPreview["before"]) =>
    overview.workloads.length > 0 && overview.workloads.every((row) => row.remaining_periods === 0);
  if (!complete(preview.after)) return "generator.incompleteCandidate";
  if (!complete(preview.before)) return "generator.incompleteBaseline";
  if (
    preview.before.entries.some((entry) => !entry.room_id) ||
    preview.after.entries.some((entry) => !entry.room_id)
  )
    return "generator.incompleteRooms";
  return null;
}

export function generationChanges(preview: GenerationPreview) {
  const key = (entry: GenerationPreview["before"]["entries"][number]) =>
    JSON.stringify([
      entry.teaching_assignment_id,
      entry.cycle_week_id,
      entry.day_of_week,
      entry.time_slot_id,
      entry.room_id,
    ]);
  const remaining = new Map<string, number>();
  for (const entry of preview.after.entries)
    remaining.set(key(entry), (remaining.get(key(entry)) ?? 0) + 1);
  const original = preview.before.entries.filter((entry) => {
    const count = remaining.get(key(entry)) ?? 0;
    if (!count) return true;
    remaining.set(key(entry), count - 1);
    return false;
  });
  const proposed = preview.after.entries.filter((entry) => {
    const count = remaining.get(key(entry)) ?? 0;
    if (!count) return false;
    remaining.set(key(entry), count - 1);
    return true;
  });
  // pri novem sestaveni se mohou zmenit i id nezmenenych hodin
  // po odecteni shodnych terminu porovname mista uvnitr stejneho uvazku a tydne
  const scope = (entry: Entry) => `${entry.teaching_assignment_id}:${entry.cycle_week_id}`;
  const byScope = new Map<string, Entry[]>();
  for (const entry of proposed) {
    const id = scope(entry);
    const rows = byScope.get(id) ?? [];
    rows.push(entry);
    byScope.set(id, rows);
  }
  const changes: PlacementDifference[] = [];
  const unmatched: Entry[] = [];
  const pair = (before: Entry, matched: (row: Entry) => boolean) => {
    const rows = byScope.get(scope(before));
    const i = rows?.findIndex(matched) ?? -1;
    if (!rows || i < 0) return false;
    const [after] = rows.splice(i, 1);
    changes.push({ kind: "changed", before, after });
    return true;
  };
  for (const before of original) {
    if (!pair(before, (row) => row.id === before.id)) unmatched.push(before);
  }
  const moved = unmatched.filter(
    (before) =>
      !pair(
        before,
        (row) => row.day_of_week === before.day_of_week && row.time_slot_id === before.time_slot_id,
      ),
  );
  for (const before of moved) {
    if (!pair(before, () => true)) changes.push({ kind: "removed", before });
  }
  for (const rows of byScope.values()) {
    for (const after of rows) changes.push({ kind: "added", after });
  }
  return changes;
}

export function generationImpact(preview: GenerationPreview, changes = generationChanges(preview)) {
  const assignmentIds = new Set(
    changes.map((row) => (row.after ?? row.before)?.teaching_assignment_id),
  );
  const assignments = [...preview.before.assignments, ...preview.after.assignments].filter((row) =>
    assignmentIds.has(row.teaching_assignment_id),
  );
  return {
    changed: changes.filter((row) => row.kind === "changed").length,
    added: changes.filter((row) => row.kind === "added").length,
    removed: changes.filter((row) => row.kind === "removed").length,
    groups: [...new Set(assignments.map((row) => row.group_name))],
    teachers: new Set(assignments.map((row) => row.teacher_id)).size,
  };
}

type TransferLesson = {
  entry: Entry;
  assignment: GenerationPreview["after"]["assignments"][number];
  slot: GenerationPreview["after"]["time_slots"][number];
};

type TransferPair = {
  from: TransferLesson;
  to: TransferLesson;
  students: Set<string>;
  teachers: Set<string>;
};

export function transferPairs(preview: GenerationPreview) {
  const { entries, assignments, time_slots } = preview.after;
  const byAssignment = new Map(assignments.map((a) => [a.teaching_assignment_id, a]));
  const bySlot = new Map(time_slots.map((slot) => [slot.id, slot]));
  const lessons = new Map<string, TransferLesson>();
  for (const entry of entries) {
    const assignment = byAssignment.get(entry.teaching_assignment_id);
    const slot = bySlot.get(entry.time_slot_id);
    if (slot && assignment) lessons.set(entry.id, { entry, assignment, slot });
  }
  const pairs = new Map<string, TransferPair>();
  for (const issue of preview.issues) {
    if (issue.code !== "room_transfer") continue;
    // poradi id v nalezu nevyjadruje smer presunu
    if (issue.entry_ids?.length !== 2) return null;
    const a = lessons.get(issue.entry_ids[0] ?? "");
    const b = lessons.get(issue.entry_ids[1] ?? "");
    if (
      !a ||
      !b ||
      a.entry.day_of_week !== b.entry.day_of_week ||
      a.entry.cycle_week_id !== b.entry.cycle_week_id ||
      !a.entry.room_id ||
      !b.entry.room_id ||
      a.entry.room_id === b.entry.room_id ||
      a.slot.start_time === b.slot.start_time
    )
      return null;
    const [from, to] = a.slot.start_time < b.slot.start_time ? [a, b] : [b, a];
    const key = `${from.entry.id}:${to.entry.id}`;
    const pair = pairs.get(key) ?? {
      from,
      to,
      students: new Set<string>(),
      teachers: new Set<string>(),
    };
    for (const id of issue.student_ids ?? []) pair.students.add(id);
    if (issue.teacher_id) pair.teachers.add(issue.teacher_id);
    pairs.set(key, pair);
  }
  return [...pairs.values()].sort(
    (a, b) =>
      b.students.size + b.teachers.size - a.students.size - a.teachers.size ||
      a.from.entry.day_of_week - b.from.entry.day_of_week ||
      a.from.slot.start_time.localeCompare(b.from.slot.start_time),
  );
}

export function generationRisks(issues: TimetableIssue[]) {
  return {
    errors: issues.filter((issue) => issue.severity === "error"),
    unknown: issues.filter((issue) => issue.severity !== "error" && !isPreferenceFinding(issue)),
    preferences: issues.filter(isPreferenceFinding),
  };
}

export type GenerationFindingFilter = TimetableIssue["code"] | "preferences" | "errors";

export function matchesGeneration(preview: GenerationPreview, runId: string, versionId: string) {
  return (
    preview.run_id === runId &&
    preview.before.version.id === versionId &&
    preview.after.version.id === versionId
  );
}

export function generationReviewState(
  preview: GenerationPreview,
  result: GenerationResult,
  resultRevision: string | null,
  currentRevision: string | undefined,
) {
  const risks = generationRisks(preview.issues);
  const stale =
    preview.input_revision !== preview.current_revision ||
    preview.current_revision !== currentRevision;
  const outdated = preview.result_revision !== resultRevision;
  return {
    risks,
    stale,
    outdated,
    blocked: stale || outdated || !result.complete || !result.can_accept || risks.errors.length > 0,
    unknown: risks.unknown.length > 0 || !result.verification_complete,
  };
}
