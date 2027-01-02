import type { PermanentContent } from "@modules/timetable/exports/permanent-export";

import { permanentSheet } from "@modules/timetable/exports/permanent-export";
import { scheduleCalendar } from "@modules/timetable/exports/schedule-export";
import {
  pendingPeriods,
  scheduleDays,
  schedulePeriods,
} from "@modules/timetable/grid/schedule-periods";
import { hasMissingClassData } from "@modules/timetable/schedule/board-lesson";
import { expect, it } from "vitest";

import { mustExist } from "../../must-exist";
import { common, extra, first, regular, second } from "./schedule-fixture";

it("exports distinct occurrences across the autumn clock change and escapes calendar text", () => {
  const following = {
    ...regular,
    scheduled_date: "2026-10-30",
    starts_at: "2026-10-30T08:00:00+01:00",
    ends_at: "2026-10-30T08:45:00+01:00",
    change_type: "cancelled" as const,
  };
  const description = "Žáci; 2.A, 2.B\r\n" + "Příliš žluťoučký kůň 🐎 ".repeat(8);
  const calendar = scheduleCalendar(
    [regular, regular, following, extra, extra],
    () => description,
    new Date("2026-10-01T12:00:00Z"),
  );
  for (const line of calendar.split("\r\n")) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  }
  const events = calendar.replaceAll("\r\n ", "").split("BEGIN:VEVENT\r\n").slice(1);
  expect(events).toHaveLength(3);
  expect(events[0]).toContain("UID:entry%3A2026-10-23@bod.local");
  expect(events[0]).toContain("DTSTART:20261023T060000Z");
  expect(events[0]).toContain("LOCATION:101\r\n");
  expect(events[0]).toContain(
    "DESCRIPTION:Žáci\\; 2.A\\, 2.B\\n" + "Příliš žluťoučký kůň 🐎 ".repeat(8),
  );
  expect(events[1]).toContain("DTSTART:20261030T070000Z");
  expect(events[1]).toContain("STATUS:CANCELLED");
  expect(events[1]).not.toContain("LOCATION:");
  expect(events[2]).toContain("UID:extra%3Aentry@bod.local");
  expect(events[2]).toContain("LOCATION:Knihovna");
  expect(events[2]).toContain("DTEND:20261026T084500Z");
});

it("distinguishes missing class metadata from a known empty list and cancelled extras", () => {
  expect(hasMissingClassData([extra])).toBe(true);
  expect(
    hasMissingClassData([
      { ...extra, classes: [] },
      { ...extra, status: "cancelled" },
    ]),
  ).toBe(false);
  const event = scheduleCalendar([{ ...extra, status: "cancelled" as const }], () => "");
  expect(event).toContain("STATUS:CANCELLED");
  expect(event).not.toContain("LOCATION:");
});

it("discards unrelated bell schedules while retaining real lessons outside the grid", () => {
  const current = { timetable_version_id: "v", time_slots: [first] };
  const stale = { timetable_version_id: "old", time_slots: [second] };
  expect(pendingPeriods(undefined)).toEqual([]);
  expect(pendingPeriods([current, stale])).toEqual([]);
  expect(pendingPeriods([current])).toMatchObject([{ position: 1 }]);
  const periods = schedulePeriods([extra, regular], [stale, current]);
  expect(periods.map(({ start, end, position }) => [start, end, position])).toEqual([
    ["08:00", "08:45", 1],
    ["09:00", "09:45", undefined],
  ]);
});

it.each([
  [first, { ...second, position: 1 }],
  [first, { ...first, position: 2 }],
])("never invents a period number for ambiguous bells", (a, b) => {
  const periods = schedulePeriods([], [{ timetable_version_id: "v", time_slots: [a, b] }]);
  expect(periods).toHaveLength(a.start_time === b.start_time ? 1 : 2);
  for (const period of periods) expect(period.position).toBeUndefined();
});

it("keeps all seven calendar days across a year boundary without dating the permanent grid", () => {
  const dated = scheduleDays("2026-12-28", "cs", false);
  const permanent = scheduleDays("2026-12-28", "cs", true);
  expect(dated).toHaveLength(7);
  expect(mustExist(dated[6]).id).toBe("2027-01-03");
  expect(permanent.map((day) => day.id)).toEqual(dated.map((day) => day.id));
  for (const day of permanent) expect(day).toMatchObject({ current: false, detail: undefined });
});

const assignment = { ...common, teaching_assignment_id: "a", subject_code: "ČJ" };
const entry = {
  id: "one",
  teaching_assignment_id: "a",
  cycle_week_id: "A",
  day_of_week: 1,
  time_slot_id: first.id,
  room_id: "r",
  room_code: "101",
  room_name: "Knihovna",
};
const content: PermanentContent = {
  time_slots: [second, first],
  cycle_weeks: ["B", "A"].map((code, index) => ({
    code,
    id: code,
    name: code,
    teaching_plan_id: "plan",
    position: 2 - index,
  })),
  assignments: [
    assignment,
    {
      ...assignment,
      teaching_assignment_id: "b",
      group_id: "other",
      group_name: "10.A",
      teacher_id: "t2",
    },
  ],
  entries: [
    entry,
    { ...entry, id: "two", cycle_week_id: "B" },
    {
      ...entry,
      id: "three",
      teaching_assignment_id: "b",
      day_of_week: 6,
      room_id: "gym",
      room_code: "TV",
    },
  ],
};

it.each([
  ["group", "g"],
  ["teacher", "t"],
  ["room", "r"],
] as const)("limits the permanent %s sheet and merges identical weeks", (scope, id) => {
  const sheet = permanentSheet(content, scope, id, "");
  expect(sheet.days).toHaveLength(5);
  expect(sheet.slots).toEqual([first, second]);
  expect(sheet.weeks.map((week) => week.code)).toEqual(["A", "B"]);
  expect(mustExist(sheet.days[0]).cells).toMatchObject([[{ room: "101", weekCodes: [] }], []]);
  expect(sheet.teachers).toEqual([{ id: "t", name: "Jana Nová" }]);
  expect(sheet.subjects).toEqual([{ id: "s", code: "ČJ", name: "Český jazyk" }]);
});

it("labels week-specific rooms and keeps simultaneous groups in natural order", () => {
  const entries = [
    { ...entry, id: "parallel", teaching_assignment_id: "b" },
    entry,
    {
      ...entry,
      id: "moved",
      cycle_week_id: "B",
      room_id: "new",
      room_code: null,
      room_name: "Dílna",
    },
    mustExist(content.entries[2]),
  ];
  const sheet = permanentSheet({ ...content, entries }, "group", "g", "", ["other", "g"], "cs");
  expect(sheet.days).toHaveLength(7);
  expect(mustExist(sheet.days[0]).cells[0]).toMatchObject([
    { group: "2.A", room: "101", weekCodes: ["A"] },
    { group: "2.A", room: "Dílna", weekCodes: ["B"] },
    { group: "10.A", room: "101", weekCodes: ["A"] },
  ]);
  expect(mustExist(sheet.days[5]).cells[0]).toMatchObject([{ room: "TV", weekCodes: ["A"] }]);
  const week = permanentSheet({ ...content, entries }, "student", "student", "B");
  expect(week.days).toHaveLength(5);
  expect(mustExist(week.days[0]).cells[0]).toMatchObject([{ room: "Dílna", weekCodes: [] }]);
});
