import { compareVersions } from "@modules/timetable/planning/versions/comparison";
import { expect, it } from "vitest";

import { mustExist } from "../../must-exist";
import { second } from "./schedule-fixture";
import { draft, placement } from "./version-fixture";

it("rejects comparisons across teaching plans even when lessons look identical", () => {
  const other = draft();
  other.plan.id = "different-plan";
  expect(() => compareVersions(draft(), other)).toThrow("comparison-plan-mismatch");
});

it("matches copied lessons by clock time even if grid, slot and entry identifiers change", () => {
  const copy = draft([placement("new", { time_slot_id: "new-slot" })]);
  copy.time_slots[0] = {
    ...mustExist(copy.time_slots[0]),
    id: "new-slot",
    time_grid_id: "new-grid",
  };
  expect(compareVersions(draft(), copy)).toEqual([]);
});

it("subtracts unchanged parallel lessons once before pairing a room change", () => {
  const before = draft([placement("a"), placement("b")]);
  const after = draft([
    placement("c", { room_code: null, room_name: "Dílna", room_id: "workshop" }),
    placement("d"),
  ]);
  expect(compareVersions(before, after)).toMatchObject([
    {
      kind: "changed",
      approximate: false,
      before: { room: "101", week: "A", group: "2.A", start: "08:00" },
      after: { room: "Dílna", subject: "Český jazyk", teacher: "Jana Nová", end: "08:45" },
    },
  ]);
});

it("shows a lock change even when placement, room and teacher stay the same", () => {
  const after = draft([placement("locked", { is_locked: true })]);
  expect(compareVersions(draft(), after)).toMatchObject([
    { kind: "changed", approximate: false, after: { entry: { is_locked: true } } },
  ]);
});

it("keeps changes across cycle weeks separate from a shift within the same week", () => {
  const moved = placement("new", { time_slot_id: second.id });
  expect(compareVersions(draft(), draft([moved]))).toMatchObject([
    { kind: "changed", approximate: false, before: { position: 1 }, after: { position: 2 } },
  ]);
  expect(compareVersions(draft(), draft([{ ...moved, cycle_week_id: "week-b" }]))).toMatchObject([
    { kind: "removed", before: { week: "A" } },
    { kind: "added", after: { week: "B" } },
  ]);
});

it("marks ambiguous matches as approximate while retaining every unmatched lesson", () => {
  const before = draft([placement("fri"), placement("mon", { day_of_week: 1 })]);
  const after = draft([placement("wed", { day_of_week: 3 })]);
  expect(compareVersions(before, after)).toMatchObject([
    { id: "mon:wed", kind: "changed", approximate: true },
    { id: "fri:", kind: "removed", approximate: false },
  ]);
  expect(compareVersions(after, before)).toMatchObject([
    { id: "wed:mon", kind: "changed", approximate: true },
    { id: ":fri", kind: "added", approximate: false },
  ]);
});
