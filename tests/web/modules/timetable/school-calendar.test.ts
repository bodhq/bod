import { describe, expect, it } from "vitest";

import {
  czechTerms,
  districts,
  selectedTerms,
} from "../../../../modules/timetable/web/src/preparation/calendar/czech-terms";
import { daysOffPreview } from "../../../../modules/timetable/web/src/preparation/calendar/days-off";
import { monthEntries } from "../../../../modules/timetable/web/src/preparation/calendar/month-entries";
import { mustExist } from "../../must-exist";

const year = { starts_on: "2026-09-01", ends_on: "2027-09-01" };

const saved = (calendar_date: string, is_teaching_day = false, reason = "Volno") => ({
  calendar_date,
  is_teaching_day,
  reason,
});

describe("school calendar previews", () => {
  it.each([
    ["2026-08-31", "2026-09-01"],
    ["2027-08-31", "2027-09-01"],
    ["2027-02-29", "2027-03-01"],
    ["2026-12-02", "2026-12-01"],
  ])("rejects an invalid interval %s – %s as a whole", (from, to) => {
    expect(daysOffPreview({ from, to }, year, [])).toBeNull();
  });

  it("counts a saved Saturday once and keeps both weekdays across the clock change", () => {
    const saturday = saved("2027-03-27", true);
    expect(daysOffPreview({ from: "2027-03-26", to: "2027-03-29" }, year, [saturday])).toEqual({
      dates: ["2027-03-26", "2027-03-29"],
      weekends: 1,
      skipped: [saturday],
    });
  });

  it("prioritizes public holidays regardless of selection order and respects saved overrides", () => {
    const override = saved("2026-12-23", true);
    const calendar = czechTerms(year, [override, saved("2026-09-02")], "");
    if (!calendar) throw new Error("Missing calendar for 2026/27");
    const result = selectedTerms(calendar, ["christmas", "public"]);
    expect(result).toEqual(selectedTerms(calendar, ["public", "christmas"]));
    expect(result.skipped).toEqual([override]);
    expect(result.dates.filter((date) => date.startsWith("2026-12"))).toEqual([
      "2026-12-24",
      "2026-12-25",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
    ]);
    expect(result.reasons.get("2026-12-24")).toBe("public");
    expect(result.reasons.get("2026-12-28")).toBe("christmas");
    expect(selectedTerms(calendar, ["spring"]).dates).toEqual([]);
  });

  it("assigns each district one working week and covers all six spring starts", () => {
    const starts = new Set<string>();
    for (const district of districts) {
      const calendar = czechTerms(year, [], district);
      if (!calendar) throw new Error(district);
      const { dates } = selectedTerms(calendar, ["spring"]);
      expect(dates, district).toHaveLength(5);
      expect(dates.map((date) => new Date(date).getUTCDay())).toEqual([1, 2, 3, 4, 5]);
      starts.add(mustExist(dates[0]));
    }
    expect(starts.size).toBe(6);
  });

  it("keeps September's saved ranges separate by reason, teaching status and gaps", () => {
    const days = [
      saved("2026-10-01"),
      saved("2026-09-30"),
      saved("2026-09-28", true),
      saved("2026-09-25", false, "Školení"),
      saved("2026-09-27"),
      saved("2026-09-26"),
    ];
    const month = monthEntries("2026-09", days, year);
    expect(month.supported).toBe(true);
    expect(month.suggestions.has("2026-09-28")).toBe(false);
    expect(month.confirmed.map(({ from, to }) => [from, to])).toEqual([
      ["2026-09-25", "2026-09-25"],
      ["2026-09-26", "2026-09-27"],
      ["2026-09-28", "2026-09-28"],
      ["2026-09-30", "2026-09-30"],
    ]);
    const unsupported = monthEntries("2026-09", days, { ...year, starts_on: "2026-09-02" });
    expect(unsupported).toMatchObject({
      supported: false,
      proposed: [],
      confirmed: month.confirmed,
    });
  });
});
