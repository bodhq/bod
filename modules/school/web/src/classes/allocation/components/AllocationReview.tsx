import type { AllocationModel } from "../hooks/useClassAllocation";

import { DataTable, DetailSection, Pagination, RecordRow, ValueText } from "@bod/core";

const conflictKeys = {
  class_name_exists: "allocation.conflict.class_name_exists",
  teacher_missing_or_inactive: "allocation.conflict.teacher_missing_or_inactive",
  teacher_role_missing: "allocation.conflict.teacher_role_missing",
  student_missing_or_inactive: "allocation.conflict.student_missing_or_inactive",
  student_role_missing: "allocation.conflict.student_role_missing",
  existing_enrollment_overlap: "allocation.conflict.existing_enrollment_overlap",
  invalid_allowed_class_keys: "allocation.conflict.invalid_allowed_class_keys",
  invalid_selected_class_key: "allocation.conflict.invalid_selected_class_key",
  selected_class_capacity_exceeded: "allocation.conflict.selected_class_capacity_exceeded",
  allocation_unassigned: "allocation.conflict.allocation_unassigned",
} as const;
export function AllocationReview({ m }: { m: AllocationModel }) {
  const preview = m.snapshot?.data;
  if (!preview) return null;
  const label = (code: string) =>
    m.t(
      Object.hasOwn(conflictKeys, code)
        ? conflictKeys[code as keyof typeof conflictKeys]
        : "allocation.conflict.unknown",
    );
  const offset = Math.min(
    m.offset,
    Math.max(0, Math.floor((preview.students.length - 1) / 30) * 30),
  );
  return (
    <div className="ui-stack">
      <p>{m.t("allocation.reviewHint")}</p>
      {!preview.confirmation_available && <p role="alert">{m.t("allocation.blocked")}</p>}
      <DetailSection title={m.t("allocation.classSummary")}>
        <ul className="ui-plain-list">
          {preview.classes.map((row) => (
            <RecordRow key={row.key} title={row.name}>
              <ValueText>
                {m.t("allocation.used", { count: row.assigned_count, capacity: row.capacity })}
              </ValueText>
              {row.conflicts.length > 0 && (
                <ul>
                  {row.conflicts.map((code) => (
                    <li key={code}>{label(code)}</li>
                  ))}
                </ul>
              )}
            </RecordRow>
          ))}
        </ul>
      </DetailSection>
      <DetailSection title={m.t("allocation.assigned")}>
        <DataTable
          label={m.t("allocation.assigned")}
          rows={preview.students.slice(offset, offset + 30)}
          getKey={(row) => row.student_id}
          columns={[
            {
              key: "student",
              label: m.t("allocation.student"),
              render: (row) => (
                <div>
                  {row.name ?? m.t("allocation.student")}
                  {!!row.conflicts?.length && (
                    <ul>
                      {row.conflicts.map((code) => (
                        <li key={code}>{label(code)}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ),
            },
            {
              key: "class",
              label: m.t("allocation.destination"),
              render: (row) =>
                preview.classes.find((item) => item.key === row.assigned_class_key)?.name ??
                m.t("allocation.unassigned"),
            },
            {
              key: "method",
              label: m.t("allocation.assignment"),
              render: (row) =>
                m.t(
                  row.assignment_type === "manual"
                    ? "allocation.manual"
                    : row.assignment_type === "automatic"
                      ? "allocation.auto"
                      : "allocation.unassigned",
                ),
            },
          ]}
        />
        <Pagination
          offset={offset}
          pageSize={30}
          count={preview.students.slice(offset, offset + 30).length}
          total={preview.students.length}
          onChange={m.setOffset}
        />
      </DetailSection>
    </div>
  );
}
