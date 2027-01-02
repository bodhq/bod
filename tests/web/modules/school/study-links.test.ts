import type { StudyEventRead } from "@bod/api-client";

import { studyLinks } from "@modules/school/administration/history/study-links";
import { expect, it } from "vitest";

function event(id: string, event_type: StudyEventRead["event_type"], effective_on: string) {
  return { id, event_type, effective_on, student_id: "student", institution_id: "school" };
}

const start = event("start", "interrupted", "2026-02-01");
const end = event("end", "ended", "2026-06-30");
const resume = event("resume", "resumed", "2026-03-01");

const links = (rows: Parameters<typeof studyLinks>[0]) =>
  studyLinks(rows, "student", "school", true);

it("reports a departure during an interruption, excluding obsolete or unrelated events", () => {
  expect(
    links([
      end,
      start,
      { ...resume, superseded: true },
      { ...resume, student_id: "other" },
      { ...resume, institution_id: "other" },
    ]).get("end"),
  ).toMatchObject({ start: start.effective_on, warning: "review.departureDuringBreak" });
  expect(studyLinks([start, end], "student", "school", false).size).toBe(0);
});
it("links a return to the correct period and resets on admission", () => {
  const history = links([end, resume, start]);
  expect(history.get("resume")?.start).toBe(start.effective_on);
  expect(history.has("end")).toBe(false);
  expect(links([start, event("new", "transfer_in", "2026-04-01"), end]).has("end")).toBe(false);
  expect(links([resume]).get("resume")?.warning).toBe("review.missingBreak");
});
it("does not guess between overlapping breaks or same-day transitions", () => {
  const overlap = links([start, event("second", "interrupted", "2026-02-10"), resume]);
  expect(overlap.get("start")?.warning).toBe("review.overlappingBreaks");
  expect(overlap.get("resume")?.start).toBeUndefined();
  expect(
    links([start, { ...resume, effective_on: start.effective_on }]).get("resume")?.warning,
  ).toBe("review.ambiguousTransition");
});
it("keeps simultaneous field and mode changes separate from the interruption", () => {
  const history = links([
    start,
    event("a", "field_changed", "2026-02-20"),
    event("b", "form_changed", "2026-02-20"),
    resume,
  ]);
  for (const id of ["a", "b"]) expect(history.get(id)?.warning).toBe("review.concurrentChanges");
  expect(history.get("resume")?.start).toBe(start.effective_on);
});
it("checks each period separately and excludes the return day", () => {
  const pause = event("pause", "interrupted", "2023-03-01");
  for (const [date, months, overLimit] of [
    ["2025-03-01", 24, false],
    ["2025-04-01", 25, true],
  ] as const) {
    expect(links([pause, event("return", "resumed", date)]).get("return")?.months).toEqual({
      full: months,
      touched: months,
      total: undefined,
      overLimit,
    });
  }
});
it("counts a shared month once and resets at the next admission", () => {
  const rows = [
    event("in", "started", "2025-09-01"),
    start,
    event("back", "resumed", "2026-02-11"),
    event("again", "interrupted", "2026-02-20"),
    resume,
  ];
  expect(links(rows).get("resume")?.months).toMatchObject({ full: 0, touched: 1, total: 1 });
  expect(
    links([
      ...rows,
      end,
      event("next", "transfer_in", "2026-09-01"),
      event("p", "interrupted", "2026-10-01"),
      event("r", "resumed", "2026-12-01"),
    ]).get("r")?.months?.total,
  ).toBe(2);
});
it("withholds the total after an orphan return", () => {
  expect(
    links([
      event("in", "started", "2025-09-01"),
      event("orphan", "resumed", "2025-12-01"),
      start,
      resume,
    ]).get("resume")?.months?.total,
  ).toBeUndefined();
});
