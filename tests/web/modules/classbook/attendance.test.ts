import {
  attendancePeriodError,
  attendanceSummary,
  initialAttendancePeriod,
} from "@modules/classbook/attendance/attendance";
import { expect, it } from "vitest";

import { record } from "./attendance-fixture";

it("counts actual minutes and rejects malformed periods", () => {
  expect(
    attendanceSummary([
      record("late", { absence_minutes: 7 }),
      record("early", { absence_minutes: 12 }),
      record("unknown", { absence_minutes: null }),
    ]),
  ).toEqual({ records: 3, minutes: 19, unknownMinutes: 1, pending: 0 });
  expect(attendancePeriodError("2026-02-30", "2026-03-01")).toBeTruthy();
  expect(attendancePeriodError("", "2026-03-01")).toBeTruthy();
  expect(attendancePeriodError("2026-03-01", "2026-03-01")).toBeNull();
  expect(initialAttendancePeriod().from).toMatch(/^\d{4}-\d{2}-01$/);
});
