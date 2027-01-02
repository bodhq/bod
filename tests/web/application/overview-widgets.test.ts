import {
  defaultWidgets,
  moveWidget,
  period,
  readWidgets,
  sources,
  widgetCatalog,
} from "@application/overview/widgets/catalog";
import { expect, it } from "vitest";

const all = [...new Set(Object.values(sources))];
it("offers multiple metrics from each installed module", () => {
  expect(all).toHaveLength(10);
  const staff = widgetCatalog(() => true, all, false, false);
  for (const source of all)
    expect(staff.filter((id) => sources[id] === source).length).toBeGreaterThanOrEqual(2);
  expect(widgetCatalog(() => true, [], false, false)).toEqual([]);
});
it("limits the picker and role presets to available data", () => {
  const rights = new Set([
    "assignments.submit",
    "grading.read",
    "classbook.read",
    "forms.respond",
    "communication.use",
    "timetable.read",
  ]);
  const student = widgetCatalog(
    (p) => rights.has(p),
    ["assignments", "grading", "classbook", "communication", "timetable"],
    true,
    false,
  );
  expect(defaultWidgets(student, true, false).map((w) => w.id)).toEqual([
    "marks",
    "todo",
    "unread",
  ]);
  expect(student).not.toContain("unpublished");
  expect(student).not.toContain("preparing");
  expect(student).not.toContain("respond");
  expect(student).toContain("absent");
  const parent = widgetCatalog((p) => rights.has(p), ["classbook", "timetable"], true, true);
  expect(parent).toEqual([]);
});
it("preserves deliberate empty layouts and repairs malformed local preferences", () => {
  expect(readWidgets(undefined)).toBeNull();
  expect(readWidgets([])).toEqual([]);
  expect(
    readWidgets([
      null,
      { id: "constructor" },
      { id: "bad" },
      { id: "events", display: "bars", days: 14, wide: true },
      { id: "events" },
      { id: "marks", display: "bad", days: 300 },
    ]),
  ).toEqual([
    { id: "events", display: "bars", days: 14, wide: true },
    { id: "marks", display: "count", wide: false },
  ]);
  expect(period("marks")).toBe(30);
  expect(period("events")).toBe(7);
});
it("moves a widget with its own preferences without mutating role defaults", () => {
  const original = defaultWidgets(["events", "unread", "bookings"], false, false);
  const moved = moveWidget(original, "bookings", -1);
  expect(moved.map((w) => w.id)).toEqual(["events", "bookings", "unread"]);
  expect(moved[1]).toEqual(original[2]);
  expect(moveWidget(moved, "events", -1)).toBe(moved);
});

it.each(["ring", "stacked"])("retains the %s visualization", (display) => {
  expect(readWidgets([{ id: "events", display, wide: true, days: 14 }])).toEqual([
    { id: "events", display, wide: true, days: 14 },
  ]);
});
