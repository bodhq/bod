import type { AssignmentWeekPlacement } from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

export type PlacementChange = {
  kind: "added" | "removed" | "changed";
  before?: Row;
  after?: Row;
};

// nezmenene zaznamy odecteme po jednom; presuny parujeme jen podle skutecne identity
export function placementChanges(before: Row[], after: Row[]): PlacementChange[] {
  const scope = (row: Row) => [row.teaching_assignment_id, row.cycle_week_id];
  const identity = (row: Row) => row.id ?? row.entry_id;
  const signature = (row: Row) =>
    JSON.stringify([
      ...scope(row),
      identity(row) ?? null,
      row.day_of_week,
      row.time_slot_id,
      row.room_id ?? null,
      !!row.is_locked,
    ]);
  const matching = new Map<string, Row[]>();
  const remaining = new Set(after);
  for (const row of after) {
    const key = signature(row);
    const bucket = matching.get(key) ?? [];
    bucket.push(row);
    matching.set(key, bucket);
  }
  const removed = before.filter((row) => {
    const same = matching.get(signature(row))?.pop();
    if (!same) return true;
    remaining.delete(same);
    return false;
  });
  const byIdentity = new Map(
    [...remaining]
      .filter((row) => identity(row))
      .map((row) => [JSON.stringify([...scope(row), identity(row)]), row]),
  );
  const changes: PlacementChange[] = removed.map((row) => {
    const next = identity(row)
      ? byIdentity.get(JSON.stringify([...scope(row), identity(row)]))
      : undefined;
    if (!next || !remaining.delete(next)) return { kind: "removed", before: row };
    return { kind: "changed", before: row, after: next };
  });
  return changes.concat(
    [...remaining].map((row): PlacementChange => ({ kind: "added", after: row })),
  );
}

// kazda polozka nahrazuje celou dvojici uvazek/tyden; ostatni hodiny se zachovaji
export function placementReplacements(
  entries: Row[],
  changed: Row[],
  removed: string[] = [],
  members: Row[] = [],
): AssignmentWeekPlacement[] {
  const scopes = new Map<string, { assignment: string; week: string }>();
  const add = (row: Row) => {
    const assignment = String(row.teaching_assignment_id),
      week = String(row.cycle_week_id);
    scopes.set(`${assignment}:${week}`, { assignment, week });
  };
  for (const row of [
    ...changed,
    ...entries.filter(
      (row) => removed.includes(String(row.id)) || changed.some((next) => next.id === row.id),
    ),
  ])
    add(row);
  let previous = 0;
  while (previous !== scopes.size) {
    previous = scopes.size;
    for (const member of members) {
      if (!scopes.has(`${member.teaching_assignment_id}:${member.cycle_week_id}`)) continue;
      for (const paired of members.filter((row) => row.block_id === member.block_id)) add(paired);
    }
  }
  const updated = entries
    .filter(
      (row) => !removed.includes(String(row.id)) && !changed.some((next) => next.id === row.id),
    )
    .concat(changed);
  return [...scopes.values()].map(({ assignment, week }) => ({
    teaching_assignment_id: assignment,
    cycle_week_id: week,
    terms: updated
      .filter((row) => row.teaching_assignment_id === assignment && row.cycle_week_id === week)
      .map((row) => ({
        ...(typeof row.id === "string" && /^[0-9a-f]{8}-/i.test(row.id)
          ? { entry_id: row.id }
          : {}),
        day_of_week: Number(row.day_of_week),
        time_slot_id: String(row.time_slot_id),
        room_id: row.room_id ? String(row.room_id) : null,
      })),
  }));
}

// presun zasahuje jen navazujici blok obsahujici vybranou hodinu, ne cely den
export function movingBlockEntries(
  entries: Row[],
  assignments: Row[],
  members: Row[],
  moving: Row,
  slots: Row[],
): string[] {
  const ids = new Set([String(moving.teaching_assignment_id)]);
  for (const member of members.filter(
    (row) =>
      row.teaching_assignment_id === moving.teaching_assignment_id &&
      row.cycle_week_id === moving.cycle_week_id,
  ))
    for (const other of members.filter((row) => row.block_id === member.block_id))
      ids.add(String(other.teaching_assignment_id));
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const length = assignments
    .filter((row) => ids.has(String(row.id)))
    .reduce((value, row) => {
      const count = Math.max(1, Number(row.consecutive_periods) || 1);
      return (value * count) / gcd(value, count);
    }, 1);
  const position = (row: Row) => slots.findIndex((slot) => slot.id === row.time_slot_id);
  const own = entries
    .filter(
      (row) =>
        row.teaching_assignment_id === moving.teaching_assignment_id &&
        row.cycle_week_id === moving.cycle_week_id &&
        row.day_of_week === moving.day_of_week,
    )
    .sort((a, b) => position(a) - position(b));
  const index = own.findIndex((row) => row.id === moving.id);
  if (index < 0) return [];
  let start = index;
  while (start > 0 && position(own[start] ?? {}) === position(own[start - 1] ?? {}) + 1) start--;
  const offset = start + Math.floor((index - start) / length) * length;
  const selected = new Set(own.slice(offset, offset + length).map((row) => row.time_slot_id));
  return entries
    .filter(
      (row) =>
        ids.has(String(row.teaching_assignment_id)) &&
        row.cycle_week_id === moving.cycle_week_id &&
        row.day_of_week === moving.day_of_week &&
        selected.has(row.time_slot_id),
    )
    .map((row) => String(row.id));
}
