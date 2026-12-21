import type { useTimetableStudio } from "./useTimetableStudio";

import { useMutation } from "@tanstack/react-query";

export function usePlacementConflict(
  model: ReturnType<typeof useTimetableStudio>,
  revision: string,
) {
  const reload = useMutation({ mutationFn: model.refresh, retry: false });
  const refreshed =
    reload.isSuccess && !!model.data.overview && model.data.overview.revision !== revision;
  const origin = model.placementDraft?.origin;
  const before = origin?.existing;
  const current = before && model.entries.find((row) => row.id === before.id);
  const proposed = origin?.initial;
  const canEdit =
    proposed &&
    model.writable &&
    !model.planning.errors.length &&
    model.assignments.some((row) => row.id === proposed.teaching_assignment_id) &&
    model.weeks.some((row) => row.id === proposed.cycle_week_id) &&
    model.slots.some((row) => row.id === proposed.time_slot_id) &&
    (!before ||
      (current &&
        !current.is_locked &&
        current.teaching_assignment_id === before.teaching_assignment_id &&
        current.cycle_week_id === before.cycle_week_id));

  // zachovame jen vlastni upravy. ostatni terminy uvazku se sestavi z cerstveho rozvrhu
  let initial = proposed;
  if (before && current && proposed) {
    initial = { ...current };
    if (
      before.day_of_week !== proposed.day_of_week ||
      before.time_slot_id !== proposed.time_slot_id
    ) {
      initial.day_of_week = proposed.day_of_week;
      initial.time_slot_id = proposed.time_slot_id;
    }
    if ((before.room_id ?? null) !== (proposed.room_id ?? null)) initial.room_id = proposed.room_id;
  }
  return {
    reload,
    refreshed,
    current,
    removed: refreshed && !!before && !current,
    proposal: refreshed && canEdit ? initial : undefined,
  };
}
