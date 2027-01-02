import {
  additionalTargetName,
  classDraft,
  gradeOptions,
  sameSelection,
  targetNameLimit,
  targetNameTooLong,
  validTransitions,
  workloadChoices,
} from "@modules/school/years/rollover/model";
import { expect, it } from "vitest";

const source = classDraft({ id: "a", name: "1.A", grade_level: 1, class_teacher_id: "teacher" });
const split = { ...source, key: "b", target_name: "2.B", default_for_source: false };

it("increments only a matching grade prefix and keeps the class teacher", () => {
  expect(source).toMatchObject({
    source_class_id: "a",
    target_grade_level: 2,
    target_name: "2.A",
    class_teacher_id: "teacher",
  });
  expect(classDraft({ id: "b", name: "Prima", grade_level: 1 }).target_name).toBe("Prima");
  for (const grade_level of [gradeOptions.at(-1), undefined, "?"])
    expect(classDraft({ id: "x", grade_level }).target_grade_level).toBeNull();
});

it("requires a single primary destination for each transferred class", () => {
  expect(validTransitions([source, split], [])).toBe(true);
  expect(validTransitions([], [])).toBe(false);
  expect(validTransitions([split], [])).toBe(false);
  for (const change of [
    { default_for_source: true },
    { key: "a" },
    { target_name: " 2.A " },
    { target_name: " " },
    { source_class_id: "unknown" },
  ])
    expect(validTransitions([source, { ...split, ...change }], [])).toBe(false);
  expect(validTransitions([source], [{ name: "2.A" }])).toBe(false);
  expect(validTransitions([{ ...source, outcome: "graduate" }], [{ name: "2.A" }])).toBe(true);
});

it("trims by unicode code point and advances an occupied suffix", () => {
  const full = "🟢".repeat(targetNameLimit);
  expect(targetNameTooLong(full)).toBe(false);
  expect(targetNameTooLong(full + "a")).toBe(true);
  const second = additionalTargetName(full, new Set());
  const third = additionalTargetName(full, new Set([second]));
  expect(third).toBe("🟢".repeat(targetNameLimit - 4) + " (3)");
  expect(validTransitions([{ ...source, target_name: full + "x" }], [])).toBe(false);
});

it("compares selections as sets and keeps skipped workloads distinguishable", () => {
  expect(sameSelection(["a", "b"], ["b", "a", "a"])).toBe(true);
  expect(sameSelection(["a", "b"], ["a", "c"])).toBe(false);
  expect(workloadChoices(null)).toEqual([]);
  const skipped = { id: "b", skip_reasons: ["missing"] };
  expect(
    workloadChoices({
      workload_review: [{ id: "a" }],
      skipped_workload_review: [skipped],
    } as unknown as Parameters<typeof workloadChoices>[0]),
  ).toEqual([{ id: "a", skip_reasons: [] }, skipped]);
});
