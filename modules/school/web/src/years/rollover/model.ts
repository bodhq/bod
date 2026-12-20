import type {
  ClassTransition,
  RolloverPreview,
  RolloverSkippedWorkload,
  RolloverWorkloadReview,
} from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

export type ClassOutcome = "transfer" | "graduate" | "skip";
export type ClassDraft = ClassTransition & { key: string; outcome: ClassOutcome };

export type WorkloadChoice = RolloverWorkloadReview & {
  skip_reasons: RolloverSkippedWorkload["skip_reasons"];
};

export function workloadChoices(preview: RolloverPreview | null): WorkloadChoice[] {
  return [
    ...(preview?.workload_review ?? []).map((row) => ({ ...row, skip_reasons: [] })),
    ...(preview?.skipped_workload_review ?? []),
  ];
}

export function sameSelection(left: readonly string[], right: readonly string[]) {
  const ids = new Set(left);
  return ids.size === new Set(right).size && right.every((id) => ids.has(id));
}

export function classDraft(row: Row): ClassDraft {
  const grade = Number(row.grade_level);
  const next = Number.isInteger(grade) && grade >= 1 && grade < 13 ? grade + 1 : null;
  const name = String(row.name ?? "");
  return {
    key: String(row.id),
    source_class_id: String(row.id),
    target_name:
      next && name.startsWith(`${grade}.`) ? `${next}${name.slice(String(grade).length)}` : name,
    target_grade_level: next,
    class_teacher_id: row.class_teacher_id ? String(row.class_teacher_id) : null,
    default_for_source: true,
    outcome: "transfer",
  };
}

export const targetNameLimit = 30;

export function targetNameTooLong(value: string) {
  return Array.from(value.trim()).length > targetNameLimit;
}

export function additionalTargetName(original: string, names: ReadonlySet<string>) {
  const base = Array.from(original.trim());
  for (let index = 2; ; index++) {
    const suffix = ` (${index})`;
    const prefix = base
      .slice(0, targetNameLimit - suffix.length)
      .join("")
      .trimEnd();
    const name = (prefix + suffix).trim();
    if (!names.has(name)) return name;
  }
}

export function validTransitions(rows: ClassDraft[], existing: Row[]) {
  const included = rows.filter((row) => row.outcome === "transfer");
  const names = included.map((row) => row.target_name.trim());
  return (
    rows.length > 0 &&
    new Set(rows.map((row) => row.key)).size === rows.length &&
    new Set(included.filter((row) => row.default_for_source).map((row) => row.source_class_id))
      .size === included.filter((row) => row.default_for_source).length &&
    included.every((row) =>
      included.some(
        (other) => other.source_class_id === row.source_class_id && other.default_for_source,
      ),
    ) &&
    rows.filter((row) => row.outcome === "graduate").length <= 200 &&
    rows.filter((row) => row.outcome === "skip").length <= 200 &&
    included.length <= 200 &&
    names.every((name) => name.length > 0 && !targetNameTooLong(name)) &&
    new Set(names).size === names.length &&
    names.every((name) => !existing.some((row) => row.name === name))
  );
}
