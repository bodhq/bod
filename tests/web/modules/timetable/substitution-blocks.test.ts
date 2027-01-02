import type {
  LessonChangesCreate,
  ScheduleLesson,
  SubstitutionPreview,
} from "@bod/api-client/types.gen";

import {
  canProposeChange,
  incompleteBlocks,
  needsSubstitution,
  remainingBlock,
} from "@modules/timetable/substitution/lessons/model";
import { expect, it } from "vitest";

import { regular } from "./schedule-fixture";

const day = "2026-09-01";

const lesson = (id: string) =>
  ({
    ...regular,
    change_type: null,
    scheduled_date: day,
    timetable_entry_id: id,
    lesson_occurrence_id: "occ-" + id,
    teacher_id: "teacher",
    room_id: "room",
    timetable_version_id: "plan",
    subject_id: "subject",
    group_id: "group",
    unresolved_reasons: ["teacher_unavailable"],
  }) as ScheduleLesson;

const a = lesson("one"),
  b = lesson("two");
const change = {
  change_type: "cancelled",
  lesson_occurrence_id: a.lesson_occurrence_id,
} as LessonChangesCreate;
const issue = {
  first_date: day,
  entry_ids: ["two"],
  code: "consecutive_substitution",
  severity: "error",
  actual_consecutive_periods: 1,
  required_consecutive_periods: 2,
};

const preview = (...introduced: unknown[]) =>
  ({ issue_changes: { introduced } }) as SubstitutionPreview;

it("offers changes only to the scheduled teacher for active lessons", () => {
  expect(canProposeChange(a, "teacher")).toBe(true);
  expect(canProposeChange(a, "other")).toBe(false);
  expect(needsSubstitution(a)).toBe(true);
  const cancelled = { ...a, change_type: "cancelled" } as ScheduleLesson;
  expect(needsSubstitution(cancelled)).toBe(false);
  expect(canProposeChange(cancelled, "teacher")).toBe(false);
  expect(needsSubstitution({ ...a, unresolved_reasons: [] })).toBe(false);
});

it("limits a block correction to unselected lessons on the original day", () => {
  const block = { ...issue, code: "block_substitution", entry_ids: ["one", "two"] };
  const lessons = [a, b, { ...b, scheduled_date: "2026-09-08" }];
  expect(incompleteBlocks(preview(issue), lessons, [change])).toBeNull();
  expect(incompleteBlocks(preview(block, block), lessons, [change])).toEqual([b]);
  for (const invalid of [
    { occurrences: 2 },
    { entry_ids: ["two"] },
    { first_date: null },
    { entry_ids: ["one", "unknown"] },
  ])
    expect(incompleteBlocks(preview({ ...block, ...invalid }), lessons, [change])).toEqual([]);
});

it("suggests the remainder only for one unambiguous cancellation", () => {
  const result = (rows: ScheduleLesson[], ...problems: unknown[]) =>
    remainingBlock(preview(...problems), rows, [change]);
  expect(result([a, b], issue)).toEqual([b]);
  expect(result([a, b], issue, issue)).toBeNull();
  expect(result([a, b, b], issue)).toBeNull();
  expect(result([a, b], { ...issue, entry_ids: ["one"] })).toBeNull();
  expect(result([a, b], { ...issue, required_consecutive_periods: 3 })).toBeNull();
  for (const key of [
    "room_id",
    "teacher_id",
    "group_id",
    "subject_id",
    "timetable_version_id",
    "scheduled_date",
    "change_type",
  ])
    expect(result([a, { ...b, [key]: "different" }], issue)).toBeNull();
  expect(remainingBlock(preview(issue), [a, b], [change, change])).toBeNull();
});
