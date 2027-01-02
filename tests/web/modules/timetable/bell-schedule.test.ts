import { buildBellDay, clockMinutes } from "@modules/timetable/grid/bell-schedule";
import { expect, it } from "vitest";

it("previews the whole school day with the long break after the selected lesson", () => {
  const day = buildBellDay("08:00", 6, 45, 10, 20, 2);
  expect(day[0]).toEqual({ position: 1, start_time: "08:00:00", end_time: "08:45:00" });
  expect(day[2]?.start_time).toBe("10:00:00");
  expect(day[5]?.end_time).toBe("13:30:00");
});
it("rejects invalid clocks and a school day that would run past midnight", () => {
  expect(() => clockMinutes("25:00")).toThrow();
  expect(() => buildBellDay("23:30", 2, 45, 10, 20, 1)).toThrow();
  expect(() => buildBellDay("08:00", 0, 45, 10, 20, 2)).toThrow();
});

it("accepts generator boundaries and rejects out-of-range or fractional settings", () => {
  expect(buildBellDay("00:00", 12, 15, 90, 120, 12)).toHaveLength(12);
  expect(buildBellDay("00:00", 1, 180, 0, 0, 0)[0]?.end_time).toBe("03:00:00");
  for (const [index, invalid] of [
    [0, 13],
    [1, 14],
    [1, 181],
    [2, -1],
    [2, 91],
    [3, -1],
    [3, 121],
    [4, -1],
    [4, 13],
  ] as const) {
    for (const value of [invalid, 1.5]) {
      const settings: [number, number, number, number, number] = [2, 45, 10, 20, 1];
      settings[index] = value;
      expect(() => buildBellDay("00:00", ...settings)).toThrow();
    }
  }
});

import { pendingPeriods, schedulePeriods } from "@modules/timetable/grid/schedule-periods";

function bells(count: number, start = "08:00", version = "one") {
  return {
    timetable_version_id: version,
    time_slots: buildBellDay(start, count, 45, 10, 20, 2).map((slot) => ({
      ...slot,
      id: String(slot.position),
      time_grid_id: "grid",
    })),
  };
}

it.each([6, 8, 10, 12])("preserves %i known periods while waiting for lessons", (count) => {
  const schedule = bells(count);
  expect(pendingPeriods([schedule])).toHaveLength(count);
  expect(pendingPeriods([schedule])).toEqual(schedulePeriods([], [schedule]));
});
it("never guesses unknown or conflicting bells", () => {
  expect(pendingPeriods(undefined)).toEqual([]);
  expect(pendingPeriods([bells(6), bells(10, "07:00", "other")])).toEqual([]);
  expect(pendingPeriods([bells(6, "07:00")])[0]?.start).toBe("07:00");
});
