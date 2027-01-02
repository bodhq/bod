import type {
  ClassAllocationInput,
  ClassAllocationPreview,
  ClassAllocationResult,
} from "@bod/api-client";

import {
  zClassAllocationConfirm,
  zClassAllocationInput,
  zPlannedClass,
} from "@bod/api-client/zod.gen";
import { requireValue } from "@bod/core";

const fields = zPlannedClass.shape;
const grade = fields.grade_level.unwrap().unwrap();
export const limits = {
  classes: requireValue(zClassAllocationInput.shape.classes.toJSONSchema().maxItems),
  students: requireValue(zClassAllocationInput.shape.students.toJSONSchema().maxItems),
  name: requireValue(fields.name.maxLength),
  minGrade: requireValue(grade.minValue),
  maxGrade: requireValue(grade.maxValue),
  minCapacity: requireValue(fields.capacity.minValue),
  maxCapacity: requireValue(fields.capacity.maxValue),
};

export function matchesAllocation(request: ClassAllocationInput, preview: ClassAllocationPreview) {
  if (
    request.school_year_id !== preview.school_year_id ||
    request.effective_on !== preview.effective_on ||
    !zClassAllocationConfirm.shape.expected_revision.safeParse(preview.preview_revision).success ||
    request.classes.length !== preview.classes.length ||
    request.students.length !== preview.students.length
  )
    return false;
  const classes = new Map(preview.classes.map((row) => [row.key, row]));
  const students = new Map(preview.students.map((row) => [row.student_id, row]));
  const counts = new Map<string, number>();
  for (const student of request.students) {
    const row = students.get(student.student_id);
    if (!row) return false;
    if (!preview.confirmation_available) continue;
    const key = row.assigned_class_key;
    if (
      !key ||
      row.conflicts?.length ||
      !classes.has(key) ||
      (student.selected_class_key && student.selected_class_key !== key) ||
      (student.allowed_class_keys && !student.allowed_class_keys.includes(key))
    )
      return false;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return request.classes.every(({ key, name, capacity }) => {
    const row = classes.get(key);
    return (
      row?.name === name &&
      row.capacity === capacity &&
      (!preview.confirmation_available ||
        (!row.conflicts.length &&
          row.assigned_count === (counts.get(key) ?? 0) &&
          row.assigned_count <= capacity))
    );
  });
}

export function matchesCreatedClasses(
  preview: ClassAllocationPreview,
  result: ClassAllocationResult,
) {
  const ids = new Map(result.classes.map((row) => [row.key, row.class_id]));
  const assigned = new Map(result.enrollments.map((row) => [row.student_id, row.class_id]));
  return (
    result.classes.length === preview.classes.length &&
    new Set(ids.values()).size === preview.classes.length &&
    preview.classes.every((row) => !!ids.get(row.key)) &&
    result.enrollments.length === preview.students.length &&
    preview.students.every(
      (row) =>
        row.assigned_class_key && assigned.get(row.student_id) === ids.get(row.assigned_class_key),
    )
  );
}
