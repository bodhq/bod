import type { AssignmentWeekPlacement, WorkloadOverview } from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";
import type { PlacementChange } from "./placements";

import { i18n as moduleI18n } from "@bod/core";

export function entryConflicts(entry: Row, entries: Row[], assignments: Row[]) {
  const assignment = assignments.find((row) => row.id === entry.teaching_assignment_id);
  if (!assignment) return [];
  return entries
    .filter(
      (other) =>
        other.id !== entry.id &&
        other.cycle_week_id === entry.cycle_week_id &&
        other.day_of_week === entry.day_of_week &&
        other.time_slot_id === entry.time_slot_id,
    )
    .flatMap((other) => {
      const paired = assignments.find((row) => row.id === other.teaching_assignment_id);
      const conflicts: string[] = [];
      if (paired?.teacher_id && paired.teacher_id === assignment.teacher_id)
        conflicts.push(moduleI18n.t("timetable:copy.theTeacherHasAnotherLessonAtThis"));
      if (paired?.group_id && paired.group_id === assignment.group_id)
        conflicts.push(moduleI18n.t("timetable:copy.theGroupHasAnotherLessonAtThis"));
      if (entry.room_id && entry.room_id === other.room_id)
        conflicts.push(moduleI18n.t("timetable:copy.theRoomIsOccupiedAtThisTime"));
      return conflicts;
    })
    .filter((value, index, all) => all.indexOf(value) === index);
}

export function assignmentProgress(
  assignmentId: unknown,
  weekId: unknown,
  workloads: WorkloadOverview[],
) {
  const workload = workloads.find(
    (row) => row.teaching_assignment_id === assignmentId && row.cycle_week_id === weekId,
  );
  return workloadProgress(workload);
}

function workloadProgress(workload?: WorkloadOverview) {
  return {
    placed: workload?.scheduled_periods ?? 0,
    required: workload?.required_periods ?? null,
    remaining: workload?.remaining_periods ?? null,
  };
}

export function weekProgress(weekId: unknown, workloads: WorkloadOverview[]) {
  const index = new Map(
    workloads
      .filter((row) => row.cycle_week_id === weekId)
      .map((row) => [row.teaching_assignment_id, row]),
  );
  return (id: unknown) => workloadProgress(index.get(String(id)));
}

// Součet penalizací je srovnatelný jen pro stejnou výuku ve všech týdnech varianty.
export function canComparePreferences(
  changes: readonly PlacementChange[],
  assignments: Row[],
  weeks: Row[],
  workloads: WorkloadOverview[],
) {
  if (
    !changes.length ||
    changes.some(
      (change) => change.kind !== "changed" || !!change.before?.room_id !== !!change.after?.room_id,
    )
  )
    return false;
  if (!assignments.length || !weeks.length) return false;
  return weeks.every((week) => {
    const progress = weekProgress(week.id, workloads);
    return assignments.every((assignment) => {
      const row = progress(assignment.id);
      return row.required !== null && row.remaining === 0 && row.placed === row.required;
    });
  });
}

// Doporučení obsahuje i zachované termíny celého týdne bez původních ID.
// Pro kontrolu změny se vždy odesílá původní rozsah.
export function suggestedTerms(scope: AssignmentWeekPlacement, entries: Row[]) {
  const suggested = scope.terms.filter(
    (term) =>
      term.entry_id ||
      !entries.some(
        (entry) =>
          entry.teaching_assignment_id === scope.teaching_assignment_id &&
          entry.cycle_week_id === scope.cycle_week_id &&
          entry.day_of_week === term.day_of_week &&
          entry.time_slot_id === term.time_slot_id &&
          (entry.room_id ?? null) === (term.room_id ?? null),
      ),
  );
  return suggested.length ? suggested : scope.terms;
}
