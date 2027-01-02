import type { PublicationIssue, TimetableIssue } from "@bod/api-client/types.gen";

import {
  additionalFindings,
  combineStudentFindings,
  isPreferenceFinding,
} from "@modules/timetable/planning/analysis/findings";
import {
  publicationGroups,
  publicationTitle,
  splitPublicationIssues,
} from "@modules/timetable/planning/versions/publication";
import { expect, it } from "vitest";

function finding(reason: PublicationIssue["reason"], ids: string[] = []): PublicationIssue {
  return {
    code: "RESOURCE_CONFLICT",
    reason,
    message: "Kontrola",
    context: { resource: "timetable_versions", timetable_version_id: "v", entry_ids: ids },
  };
}

const overlap = finding("version_overlap");
const own = new Set(["a", "b"]);
const collision = finding("room_collision", ["a", "external"]);

it.each([
  "teacher_collision",
  "room_collision",
  "student_collision",
  "group_collision",
] as const)("separates %s only for one local and one external lesson during overlap", (reason) => {
  const conflict = finding(reason, ["external", "a"]);
  const ambiguous = [
    finding(reason),
    finding(reason, ["a"]),
    finding(reason, ["a", "b"]),
    finding(reason, ["external", "other"]),
    finding(reason, ["a", "external", "other"]),
    finding("room_capacity", ["a", "external"]),
  ];
  expect(splitPublicationIssues([conflict], own)).toEqual({
    overlap: false,
    conflicts: [],
    blockers: [conflict],
  });
  expect(splitPublicationIssues([conflict, ...ambiguous, overlap], own)).toEqual({
    overlap: true,
    conflicts: [conflict],
    blockers: ambiguous,
  });
});

it("keeps diagnostic provenance when a publication blocker shares its reason", () => {
  const diagnostic: TimetableIssue = { code: "room_collision", message: "Jiný termín" };
  expect(publicationGroups([collision, overlap], [diagnostic])).toEqual([
    {
      reason: "room_collision",
      findings: [
        { source: "publication", issue: collision },
        { source: "diagnostic", issue: diagnostic },
      ],
    },
    { reason: "version_overlap", findings: [{ source: "publication", issue: overlap }] },
  ]);
  expect(publicationTitle(overlap.reason)).toBe("publication.reason.version_overlap");
  expect(publicationTitle(collision.reason)).toBe("analysis.room_collision");
});

it("matches diagnostics independent of translation and entry order but keeps other dates and rooms", () => {
  const same: TimetableIssue = {
    code: "room_collision",
    message: "Room already occupied",
    entry_ids: ["external", "a"],
  };
  const different = [
    { ...same, room_id: "gym" },
    { ...same, first_date: "2026-10-23" },
    { ...same, cycle_week_id: "week-b" },
    { ...same, entry_ids: ["external", "b"] },
  ];
  expect(additionalFindings([same, ...different], [collision])).toEqual(different);
  expect(same.entry_ids).toEqual(["external", "a"]);
});

it("combines only equivalent student preferences and preserves penalties and original rows", () => {
  const first: TimetableIssue = {
    code: "gaps",
    severity: "warning",
    message: "Okna",
    student_ids: ["1", "2"],
    entry_ids: ["b", "a"],
    penalty: 5,
    violation_units: 2,
  };
  const second = { ...first, student_ids: ["2", "3"], entry_ids: ["a", "b"], penalty: 3 };
  const teacher = { ...first, teacher_id: "teacher" };
  const blocker = { ...first, severity: "error" as const };
  const otherWeek = { ...first, cycle_week_id: "week-b" };
  expect(combineStudentFindings([first, teacher, second, blocker, otherWeek])).toEqual([
    { ...first, student_ids: ["1", "2", "3"], penalty: 8, violation_units: 4 },
    teacher,
    blocker,
    otherWeek,
  ]);
  expect(first).toMatchObject({ entry_ids: ["b", "a"], student_ids: ["1", "2"], penalty: 5 });
});

it("counts office distance as a preference only when it has a positive nonblocking impact", () => {
  const issue: TimetableIssue = { code: "office_distance", message: "Vzdálenost" };
  expect(isPreferenceFinding(issue)).toBe(false);
  expect(isPreferenceFinding({ ...issue, violation_units: 1 })).toBe(true);
  expect(isPreferenceFinding({ ...issue, violation_units: 1, severity: "error" })).toBe(false);
});
