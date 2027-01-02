import type { AssignmentWeekPlacement, ChangePreview } from "@bod/api-client/types.gen";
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

// Server vrací všechny hodiny dotčených úvazků a týdnů v libovolném pořadí.
export function matchesPlacementPreview(
  preview: ChangePreview,
  entries: Row[],
  replacements: AssignmentWeekPlacement[],
) {
  const scope = (row: Row) => JSON.stringify([row.teaching_assignment_id, row.cycle_week_id]);
  for (const rows of [preview.before, preview.after]) {
    const ids = new Set<string>();
    for (const row of rows) {
      if (row.timetable_version_id !== preview.timetable_version_id) return false;
      if (typeof row.id !== "string" || !row.id || ids.has(row.id)) return false;
      ids.add(row.id);
    }
  }
  const scopes = new Set(replacements.map(scope));
  const current = entries.filter((row) => scopes.has(scope(row)));
  if (placementChanges(current, preview.before).length) return false;
  const position = (key: string, row: Row) =>
    JSON.stringify([key, row.day_of_week, row.time_slot_id]);
  const remaining = new Map<string, AssignmentWeekPlacement["terms"][number]>();
  for (const replacement of replacements) {
    const key = scope(replacement);
    for (const term of replacement.terms) {
      const slot = position(key, term);
      if (remaining.has(slot)) return false;
      remaining.set(slot, term);
    }
  }
  for (const row of preview.after) {
    const slot = position(scope(row), row);
    const term = remaining.get(slot);
    if (!term || (term.room_id ?? null) !== (row.room_id ?? null)) return false;
    if (term.entry_id && term.entry_id !== row.id) return false;
    remaining.delete(slot);
  }
  return remaining.size === 0;
}

function linkedAssignments(members: Row[], moving: Row) {
  const ids = new Set([String(moving.teaching_assignment_id)]);
  let previous = 0;
  while (previous !== ids.size) {
    previous = ids.size;
    for (const member of members.filter(
      (row) =>
        ids.has(String(row.teaching_assignment_id)) && row.cycle_week_id === moving.cycle_week_id,
    ))
      for (const other of members.filter((row) => row.block_id === member.block_id))
        ids.add(String(other.teaching_assignment_id));
  }
  return ids;
}

function blockLength(assignments: Row[], ids: Set<string>) {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  return assignments
    .filter((row) => ids.has(String(row.id)))
    .reduce((value, row) => {
      const count = Math.max(1, Number(row.consecutive_periods) || 1);
      return (value * count) / gcd(value, count);
    }, 1);
}

// presun zasahuje jen navazujici blok obsahujici vybranou hodinu, ne cely den
export function movingBlockEntries(
  entries: Row[],
  assignments: Row[],
  members: Row[],
  moving: Row,
  slots: Row[],
): string[] {
  const ids = linkedAssignments(members, moving);
  const length = blockLength(assignments, ids);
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
  const selected = new Set<unknown>();
  const first = position(own[offset] ?? {});
  for (const row of own.slice(offset, offset + length)) {
    if (position(row) !== first + selected.size) break;
    selected.add(row.time_slot_id);
  }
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

export function placementBlock(
  entries: Row[],
  assignments: Row[],
  members: Row[],
  entry: Row,
  slots: Row[],
) {
  const linked = new Set(movingBlockEntries(entries, assignments, members, entry, slots));
  const locked = entries.some((row) => linked.has(String(row.id)) && row.is_locked);
  return { linked, locked };
}

export function placementEdit(
  entries: Row[],
  assignments: Row[],
  members: Row[],
  slots: Row[],
  after: Row,
  before?: Row,
): { rows: Row[]; error?: "placement.blockOutsideDay" | "placement.blockLocked" } {
  if (!before) {
    const ids = linkedAssignments(members, after);
    const length = blockLength(assignments, ids);
    const start = slots.findIndex((slot) => slot.id === after.time_slot_id);
    if (start < 0 || start + length > slots.length)
      return { rows: [], error: "placement.blockOutsideDay" };
    const rows = [...ids].flatMap((assignment) =>
      slots.slice(start, start + length).map((slot, index) => {
        const selected = assignment === after.teaching_assignment_id;
        const existing =
          !selected &&
          entries.find(
            (row) =>
              row.teaching_assignment_id === assignment &&
              row.cycle_week_id === after.cycle_week_id &&
              row.day_of_week === after.day_of_week &&
              row.time_slot_id === slot.id,
          );
        if (existing) return existing;
        return {
          ...after,
          id: selected && index === 0 ? after.id : `new:${assignment}:${index}`,
          teaching_assignment_id: assignment,
          time_slot_id: slot.id,
          room_id: selected ? after.room_id : null,
        };
      }),
    );
    return { rows };
  }
  if (before.day_of_week === after.day_of_week && before.time_slot_id === after.time_slot_id)
    return { rows: [after] };
  const ids = new Set(movingBlockEntries(entries, assignments, members, before, slots));
  const linked = entries.filter((row) => ids.has(String(row.id)));
  if (linked.some((row) => row.is_locked)) return { rows: [], error: "placement.blockLocked" };
  const targetIndex = slots.findIndex((slot) => slot.id === after.time_slot_id);
  const sourceIndex = slots.findIndex((slot) => slot.id === before.time_slot_id);
  if (targetIndex < 0 || sourceIndex < 0) return { rows: [], error: "placement.blockOutsideDay" };
  const offset = targetIndex - sourceIndex;
  const rows: Row[] = [];
  for (const row of linked) {
    const target = slots[slots.findIndex((slot) => slot.id === row.time_slot_id) + offset];
    if (!target) return { rows: [], error: "placement.blockOutsideDay" };
    rows.push({
      ...(row.id === before.id ? after : row),
      day_of_week: after.day_of_week,
      time_slot_id: target.id,
    });
  }
  return { rows: rows.length ? rows : [after] };
}

export function placementSwap(
  entries: Row[],
  assignments: Row[],
  members: Row[],
  slots: Row[],
  first: Row,
  second: Row,
) {
  if (first.day_of_week === second.day_of_week && first.time_slot_id === second.time_slot_id)
    return { error: "placement.samePosition" } as const;

  // kazda hodina si ponechava vlastni tyden cyklu a ucebnu
  const shift = (from: Row, to: Row) =>
    placementEdit(
      entries,
      assignments,
      members,
      slots,
      { ...from, day_of_week: to.day_of_week, time_slot_id: to.time_slot_id },
      from,
    );
  const left = shift(first, second);
  if (left.error) return { error: left.error };
  const right = shift(second, first);
  if (right.error) return { error: right.error };
  const ids = new Set(left.rows.map((row) => row.id));
  if (right.rows.some((row) => ids.has(row.id))) return { error: "placement.sameBlock" } as const;
  return { rows: [...left.rows, ...right.rows] };
}
