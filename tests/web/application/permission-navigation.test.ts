import { assignmentAreas } from "@modules/assignments/workspace/areas";
import { classbookViews } from "@modules/classbook/workspace/navigation";
import { formFilters } from "@modules/forms/library/filters";
import { gradingAreas } from "@modules/grading/workspace/areas";
import { timetableSections } from "@modules/timetable/workspace/command-sections";
import { expect, it } from "vitest";

const allow =
  (...permissions: string[]) =>
  (id: string) =>
    permissions.includes(id);

it("does not offer an unusable school year picker to a grading teacher", () => {
  expect(gradingAreas(allow("grading.write")).items.map((x) => x.id)).toEqual([
    "book",
    "assessments",
    "classification",
  ]);
  expect(gradingAreas(allow("school.manage")).items).toEqual([]);
  expect(gradingAreas(allow("grading.manage", "school.manage")).policies).toBe(true);
});

it("reserves the class check for class teachers while keeping delegated attendance", () => {
  const can = allow("attendance.excuse", "classbook.write");
  const tabs = (scope: "none" | "read" | "decide" | "own") =>
    classbookViews(can, "teacher", scope).map((x) => x.id);
  expect(tabs("none")).toEqual(["lessons"]);
  expect(tabs("read")).toEqual(["lessons", "students", "decide"]);
  expect(tabs("decide")).toEqual(tabs("read"));
  expect(tabs("own")).toEqual([...tabs("read"), "check"]);
});

it("resolves unavailable form filters to an accessible one", () => {
  expect(formFilters(allow("forms.read")).resolve("inbox")).toBe("all");
  expect(formFilters(allow("forms.manage")).resolve("")).toBe("managed");
  expect(formFilters(allow("forms.respond")).resolve("managed")).toBe("inbox");
});

it("only offers student activities in a student context", () => {
  const can = allow("activities.respond", "activities.read");
  expect(assignmentAreas(can, false).items).toHaveLength(0);
  expect(assignmentAreas(can, true).items.map((x) => x.id)).toEqual(["quizzes", "live"]);
});

it("does not offer planning and substitution commands to a student", () => {
  expect(timetableSections(allow("timetable.read"), "student").map((s) => s.query.view)).toEqual([
    "schedule",
    "schedule",
  ]);
});
