import type { AttendanceView } from "@modules/classbook/attendance/attendance";

import {
  groupAttendance,
  summarizeAttendance,
} from "@modules/classbook/attendance/attendance-overview";
import { expect, it } from "vitest";

const lesson: AttendanceView = {
  starts_at: "2026-10-05T06:00:00Z",
  ends_at: "2026-10-05T06:45:00Z",
  subject_name: "Český jazyk",
  subject_id: "cj",
  group_name: "1.A",
  id: "attendance",
  classbook_entry_id: "entry",
  student_id: "student",
  status: "present",
  late_minutes: null,
  missed_minutes: null,
  absence_minutes: null,
  is_excused: false,
  excuse_reason: null,
  excused_by: null,
  excused_at: null,
  unexcused_by: null,
  unexcused_at: null,
  note: null,
  recorded_by: "t",
  recorded_at: "2026-10-05T06:00:00Z",
  updated_at: "2026-10-05T06:00:00Z",
  excuse_state: "not_required",
  can_request_excuse: false,
};

it("weights absence by duration, including late arrivals and early departures", () => {
  expect(
    summarizeAttendance([
      lesson,
      { ...lesson, status: "late", absence_minutes: 5, excuse_state: "pending" },
      { ...lesson, status: "released_early", absence_minutes: 10, unexcused_at: lesson.updated_at },
      {
        ...lesson,
        status: "absent",
        ends_at: "2026-10-05T06:25:00Z",
        absence_minutes: 25,
        is_excused: true,
      },
    ]),
  ).toMatchObject({
    total: 4,
    present: 1,
    absent: 1,
    late: 1,
    early: 1,
    pending: 1,
    unexcused: 1,
    excused: 1,
    missedMinutes: 40,
    lessonMinutes: 160,
    unknown: 0,
    percent: 25,
  });
});

it("withholds the percentage when any duration is missing or impossible", () => {
  expect(summarizeAttendance([]).percent).toBeNull();
  for (const absence_minutes of [null, -1, 46, NaN]) {
    expect(
      summarizeAttendance([lesson, { ...lesson, status: "late", absence_minutes }]),
    ).toMatchObject({ percent: null, unknown: 1 });
  }
});

it("groups by Prague day and subject identity, keeping unknown dates last", () => {
  const rows = [
    { ...lesson, starts_at: null, subject_id: null },
    lesson,
    { ...lesson, starts_at: "2026-10-04T22:15:00Z", ends_at: "2026-10-04T23:00:00Z" },
    { ...lesson, starts_at: "2026-10-04T06:00:00Z", subject_id: "other" },
  ];
  expect(groupAttendance(rows, "days").map(({ id, summary }) => [id, summary.total])).toEqual([
    ["2026-10-05", 2],
    ["2026-10-04", 1],
    ["unknown", 1],
  ]);
  expect(groupAttendance(rows, "subjects").map(({ id, summary }) => [id, summary.total])).toEqual([
    ["name:Český jazyk", 1],
    ["cj", 2],
    ["other", 1],
  ]);
});
