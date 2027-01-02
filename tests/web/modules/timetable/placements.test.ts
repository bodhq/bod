import {
  movingBlockEntries,
  placementBlock,
  placementChanges,
  placementEdit,
  placementReplacements,
  placementSwap,
} from "@modules/timetable/planning/editor/placements";
import { expect, it } from "vitest";

import { mustExist } from "../../must-exist";

const slots = ["one", "two", "three", "four", "five", "six"].map((id) => ({ id }));
const assignments = ["a", "b", "c"].map((id) => ({ id, consecutive_periods: id === "a" ? 2 : 1 }));
const members = ["a", "b", "b", "c"].map((teaching_assignment_id, index) => ({
  block_id: index < 2 ? "ab" : "bc",
  teaching_assignment_id,
  cycle_week_id: "A",
}));

function entry(assignment: string, slot: string, day = 1, week = "A") {
  return {
    id: crypto.randomUUID(),
    teaching_assignment_id: assignment,
    cycle_week_id: week,
    time_slot_id: slot,
    room_id: "room-" + assignment,
    day_of_week: day,
    is_locked: false,
  };
}

it("moves just the selected double period and its transitive partners", () => {
  const block = ["a", "b", "c"].flatMap((id) => [entry(id, "three"), entry(id, "four")]);
  const source = mustExist(block[1]);
  const entries = [
    entry("a", "one"),
    entry("a", "two"),
    ...block,
    entry("a", "four", 2),
    entry("c", "four", 1, "B"),
    entry("a", "six"),
  ];
  const moved = placementEdit(
    entries,
    assignments,
    members,
    slots,
    {
      ...source,
      time_slot_id: "two",
      day_of_week: 3,
      room_id: "new",
    },
    source,
  );
  expect(moved.rows).toEqual(
    block.map((row, i) => ({
      ...row,
      day_of_week: 3,
      time_slot_id: i % 2 ? "two" : "one",
      room_id: row === source ? "new" : row.room_id,
    })),
  );
  const replacements = placementReplacements(entries, moved.rows, [], members);
  expect(replacements).toHaveLength(3);
  expect(replacements.flatMap((row) => row.terms)).toHaveLength(10);
  expect(replacements.every((row) => row.cycle_week_id === "A")).toBe(true);
});

it("does not pull an unrelated lesson across a gap into a partial block", () => {
  const first = entry("a", "one");
  const later = entry("a", "four");
  expect(movingBlockEntries([first, later], assignments, [], first, slots)).toEqual([first.id]);
  expect(movingBlockEntries([later], assignments, [], first, slots)).toEqual([]);
});

it("rejects a locked partner, but changing a room alone leaves partners untouched", () => {
  const first = entry("a", "one");
  const partner = { ...entry("c", "two"), is_locked: true };
  const entries = [first, entry("a", "two"), partner];
  expect(placementBlock(entries, assignments, members, first, slots).locked).toBe(true);
  expect(
    placementEdit(entries, assignments, members, slots, { ...first, day_of_week: 3 }, first),
  ).toEqual({ rows: [], error: "placement.blockLocked" });
  const updated = { ...first, room_id: "other" };
  expect(placementEdit(entries, assignments, members, slots, updated, first).rows).toEqual([
    updated,
  ]);
});

it("creates a synchronized block without duplicating an existing partner or sending temporary IDs", () => {
  const partner = entry("b", "one");
  const target = { ...entry("a", "one"), id: "local" };
  const { rows } = placementEdit([partner], assignments, members, slots, target);
  expect(rows).toHaveLength(6);
  expect(rows).toContain(partner);
  const scopes = placementReplacements([partner], rows, [], members);
  expect(scopes.flatMap((scope) => scope.terms).filter((term) => term.entry_id)).toEqual([
    expect.objectContaining({ entry_id: partner.id, room_id: partner.room_id }),
  ]);
  expect(scopes.find((scope) => scope.teaching_assignment_id === "c")?.terms).toEqual(
    ["one", "two"].map((time_slot_id) => ({ time_slot_id, room_id: null, day_of_week: 1 })),
  );
  expect(placementReplacements([partner], [], [partner.id], members)).toHaveLength(3);
});

it.each(["six", "missing"])("refuses partial creation or movement to %s", (slot) => {
  const first = entry("a", "one");
  const target = { ...first, time_slot_id: slot };
  const entries = [first, entry("a", "two")];
  for (const before of [undefined, first])
    expect(placementEdit(entries, assignments, [], slots, target, before)).toEqual({
      rows: [],
      error: "placement.blockOutsideDay",
    });
});

it("swaps dates and slots without transferring a room, week or identity", () => {
  const a = entry("b", "one");
  const b = entry("c", "two", 4, "B");
  const swap = placementSwap([a, b], assignments, [], slots, a, b);
  expect(swap.rows).toEqual([
    { ...a, day_of_week: 4, time_slot_id: "two" },
    { ...b, day_of_week: 1, time_slot_id: "one" },
  ]);
  expect(placementChanges([a, b], mustExist(swap.rows))).toEqual([
    { kind: "changed", before: a, after: mustExist(swap.rows)[0] },
    { kind: "changed", before: b, after: mustExist(swap.rows)[1] },
  ]);
});

it("rejects swaps inside the same block, same time or with a locked destination", () => {
  const a = entry("a", "three");
  const b = entry("a", "four");
  const locked = { ...entry("b", "two"), is_locked: true };
  const swap = (other: typeof a) => placementSwap([a, b, locked], assignments, [], slots, a, other);
  expect(swap(a).error).toBe("placement.samePosition");
  expect(swap(b).error).toBe("placement.sameBlock");
  expect(swap(locked).error).toBe("placement.blockLocked");
});

it("does not infer movement when the identity or scope differs", () => {
  const a = entry("a", "one");
  const other = { ...a, cycle_week_id: "B" };
  expect(placementChanges([a], [other])).toEqual([
    { kind: "removed", before: a },
    { kind: "added", after: other },
  ]);
  const { id, ...term } = a;
  expect(placementChanges([a], [{ ...term, entry_id: id }])).toEqual([]);
  expect(placementChanges([term, { ...term }], [{ ...term }])).toEqual([
    { kind: "removed", before: term },
  ]);
});
