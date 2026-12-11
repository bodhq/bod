import type { ClassTransition } from "@bod/api-client/types.gen";
import type { Row } from "@bod/core";

export type ClassDraft = ClassTransition & { included: boolean };

export function classDraft(row: Row): ClassDraft {
  const grade = Number(row.grade_level);
  const next = Number.isInteger(grade) && grade >= 1 && grade < 13 ? grade + 1 : null;
  const name = String(row.name ?? "");
  return {
    source_class_id: String(row.id),
    target_name:
      next && name.startsWith(`${grade}.`) ? `${next}${name.slice(String(grade).length)}` : name,
    target_grade_level: next,
    class_teacher_id: row.class_teacher_id ? String(row.class_teacher_id) : null,
    default_for_source: true,
    included: true,
  };
}

export function validTransitions(rows: ClassDraft[], existing: Row[]) {
  const included = rows.filter((row) => row.included);
  const names = included.map((row) => row.target_name.trim());
  return (
    included.length > 0 &&
    included.length <= 200 &&
    names.every((name) => name.length > 0 && name.length <= 100) &&
    new Set(names).size === names.length &&
    names.every((name) => !existing.some((row) => row.name === name))
  );
}
