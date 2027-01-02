import { groupMembers, sharedStudents } from "@modules/school/groups/membership";
import "@modules/timetable/i18n";
import {
  assignmentProgress,
  canComparePreferences,
  entryConflicts,
  suggestedTerms,
} from "@modules/timetable/planning/editor/model";
import { expect, it } from "vitest";

import { mustExist } from "../../must-exist";

const assignments = [
  { id: "math", teacher_id: "teacher", group_id: "1A" },
  { id: "physics", teacher_id: "teacher", group_id: "1B" },
];
const entry = {
  id: "one",
  teaching_assignment_id: "math",
  cycle_week_id: "A",
  day_of_week: 1,
  time_slot_id: "first",
  room_id: "lab",
};
it("reports simultaneous shared teachers and rooms across groups", () => {
  expect(
    entryConflicts(
      entry,
      [entry, { ...entry, id: "two", teaching_assignment_id: "physics" }],
      assignments,
    ),
  ).toEqual(["Vyučující má současně jinou hodinu", "Učebna je současně obsazená"]);
});
it("does not mix cycle weeks or report an entry conflicting with itself", () => {
  expect(
    entryConflicts(entry, [entry, { ...entry, id: "two", cycle_week_id: "B" }], assignments),
  ).toEqual([]);
});
it("uses authoritative workload counts for the selected assignment and week", () => {
  expect(
    assignmentProgress("math", "A", [
      {
        teaching_assignment_id: "math",
        cycle_week_id: "A",
        required_periods: 2,
        scheduled_periods: 3,
        remaining_periods: -1,
      },
      {
        teaching_assignment_id: "math",
        cycle_week_id: "B",
        required_periods: 0,
        scheduled_periods: 0,
        remaining_periods: 0,
      },
    ]),
  ).toEqual({ placed: 3, required: 2, remaining: -1 });
  expect(assignmentProgress("math", "B", [])).toEqual({
    placed: 0,
    required: null,
    remaining: null,
  });
});

import {
  type PlanningContext,
  placementIssues,
} from "@modules/timetable/planning/editor/validation";

const context: PlanningContext = {
  from: "2026-09-01",
  to: "2027-07-01",
  membershipAvailable: true,
  groups: [
    { id: "1A", membership_mode: "class_enrollment", source_class_id: "classA" },
    { id: "1B", membership_mode: "explicit" },
  ],
  enrollments: [
    { student_id: "student", class_id: "classA", valid_from: "2026-09-01", valid_to: "2027-07-01" },
  ],
  memberships: [
    { student_id: "student", group_id: "1B", valid_from: "2026-09-01", valid_to: "2027-07-01" },
  ],
  slots: [
    { id: "first", start_time: "08:00:00", end_time: "08:45:00" },
    { id: "overlap", start_time: "08:30:00", end_time: "09:15:00" },
    { id: "next", start_time: "08:45:00", end_time: "09:30:00" },
  ],
  rooms: [{ id: "lab", room_type_code: "lab", capacity: 1, is_active: true }],
};
it("detects shared students across explicit and whole-class groups", () => {
  expect(sharedStudents("1A", "1B", context)).toEqual(["student"]);
  expect(
    placementIssues(
      entry,
      [
        entry,
        {
          ...entry,
          id: "two",
          teaching_assignment_id: "physics",
          time_slot_id: "overlap",
          room_id: null,
        },
      ],
      [assignments[0] ?? {}, { ...assignments[1], teacher_id: "other" }],
      context,
    ),
  ).toMatchObject([
    { code: "students_overlap", count: 1, entry: { id: "two" }, slot: { start_time: "08:30:00" } },
  ]);
});
it("does not treat successive memberships as simultaneous", () => {
  expect(
    sharedStudents("1A", "1B", {
      ...context,
      enrollments: [{ ...context.enrollments[0], valid_to: "2027-01-01" }],
      memberships: [{ ...context.memberships[0], valid_from: "2027-01-01" }],
    }),
  ).toEqual([]);
});
it("honors the planning interval and excluded end date", () => {
  expect(groupMembers("1B", { ...context, from: "2027-07-01", to: "2027-08-01" })).toEqual([]);
});
it("allows touching time slots but detects actual time overlap", () => {
  const other = { ...entry, id: "two", teaching_assignment_id: "physics", time_slot_id: "next" };
  expect(placementIssues(entry, [entry, other], assignments, context)).toEqual([]);
  expect(
    placementIssues(entry, [entry, { ...other, time_slot_id: "overlap" }], assignments, context),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: "teacher_busy",
        entry: expect.objectContaining({ id: "two" }),
      }),
    ]),
  );
});
it("validates room type and peak capacity with membership turnover", () => {
  const rows = [{ ...assignments[0], required_room_type_code: "gym" }];
  expect(placementIssues(entry, [entry], rows, context)).toEqual([{ code: "room_type" }]);
  const enrollments = [
    { student_id: "one", class_id: "classA", valid_from: "2026-09-01", valid_to: "2027-01-01" },
    { student_id: "two", class_id: "classA", valid_from: "2027-01-01", valid_to: "2027-07-01" },
  ];
  expect(placementIssues(entry, [entry], assignments, { ...context, enrollments })).toEqual([]);
  expect(
    placementIssues(entry, [entry], assignments, {
      ...context,
      enrollments: [
        ...enrollments,
        {
          student_id: "three",
          class_id: "classA",
          valid_from: "2026-09-01",
          valid_to: "2027-07-01",
        },
      ],
    }),
  ).toEqual(expect.arrayContaining([{ code: "room_capacity", capacity: 1, count: 2 }]));
});
it("does not claim student collisions without membership access", () => {
  expect(
    placementIssues(
      entry,
      [entry, { ...entry, id: "two", teaching_assignment_id: "physics", room_id: null }],
      [assignments[0] ?? {}, { ...assignments[1], teacher_id: "other" }],
      { ...context, membershipAvailable: false },
    ),
  ).toEqual([]);
});

it("compares preferences only for the same lessons across a fully scheduled cycle", () => {
  const workloads = ["A", "B"].map((cycle_week_id) => ({
    teaching_assignment_id: "math",
    cycle_week_id,
    required_periods: 1,
    scheduled_periods: 1,
    remaining_periods: 0,
  }));
  const weeks = [{ id: "A" }, { id: "B" }];
  const move = { kind: "changed" as const, before: entry, after: { ...entry, day_of_week: 2 } };
  const math = [mustExist(assignments[0])];
  expect(canComparePreferences([{ kind: "added", after: entry }], math, weeks, workloads)).toBe(
    false,
  );
  expect(canComparePreferences([{ kind: "removed", before: entry }], math, weeks, workloads)).toBe(
    false,
  );
  expect(canComparePreferences([move], math, weeks, workloads.slice(0, 1))).toBe(false);
  expect(canComparePreferences([move], assignments, weeks, workloads)).toBe(false);
  expect(canComparePreferences([move], math, weeks, workloads)).toBe(true);
  expect(
    canComparePreferences(
      [{ ...move, after: { ...entry, room_id: null } }],
      math,
      weeks,
      workloads,
    ),
  ).toBe(false);
  for (const remaining of [1, -1]) {
    expect(
      canComparePreferences([move], math, weeks, [
        mustExist(workloads[0]),
        {
          ...mustExist(workloads[1]),
          remaining_periods: remaining,
          scheduled_periods: 1 - remaining,
        },
      ]),
    ).toBe(false);
  }
});

it("shows only recommended terms without removing retained lessons from the request", () => {
  const retained = { day_of_week: 1, time_slot_id: "first", room_id: "lab" };
  const added = { ...retained, day_of_week: 2 };
  const scope = { teaching_assignment_id: "math", cycle_week_id: "A", terms: [retained, added] };
  expect(suggestedTerms(scope, [entry])).toEqual([added]);
  expect(suggestedTerms({ ...scope, cycle_week_id: "B" }, [entry])).toEqual([retained, added]);
  expect(scope.terms).toEqual([retained, added]);
});
