import type {
  GenerationPreview,
  GenerationResult,
  TimetableIssue,
} from "@bod/api-client/types.gen";

import { isPreferenceFinding } from "../analysis/findings";

export function generationImpact(preview: GenerationPreview) {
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
  const scopes = new Map<string, { before: number; after: number }>();
  for (const [side, entries] of [
    ["before", original],
    ["after", proposed],
  ] as const) {
    for (const entry of entries) {
      const id = `${entry.teaching_assignment_id}:${entry.cycle_week_id}`;
      const count = scopes.get(id) ?? { before: 0, after: 0 };
      count[side]++;
      scopes.set(id, count);
    }
  }
  const assignmentIds = new Set(
    [...original, ...proposed].map((entry) => entry.teaching_assignment_id),
  );
  const assignments = [...preview.before.assignments, ...preview.after.assignments].filter((row) =>
    assignmentIds.has(row.teaching_assignment_id),
  );
  return {
    changed: [...scopes.values()].reduce(
      (sum, scope) => sum + Math.min(scope.before, scope.after),
      0,
    ),
    added: [...scopes.values()].reduce(
      (sum, scope) => sum + Math.max(0, scope.after - scope.before),
      0,
    ),
    removed: [...scopes.values()].reduce(
      (sum, scope) => sum + Math.max(0, scope.before - scope.after),
      0,
    ),
    groups: [...new Set(assignments.map((row) => row.group_name))],
    teachers: new Set(assignments.map((row) => row.teacher_id)).size,
  };
}

export function generationRisks(issues: TimetableIssue[]) {
  return {
    errors: issues.filter((issue) => issue.severity === "error"),
    unknown: issues.filter((issue) => issue.severity !== "error" && !isPreferenceFinding(issue)),
    preferences: issues.filter(isPreferenceFinding),
  };
}

export type GenerationFindingFilter = TimetableIssue["code"] | "preferences" | "errors";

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
