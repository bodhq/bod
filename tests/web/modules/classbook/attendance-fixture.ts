import type { AttendanceView } from "@modules/classbook/attendance/attendance";

export function record(id: string, fields: Partial<AttendanceView> = {}): AttendanceView {
  return {
    id,
    student_id: "anna",
    classbook_entry_id: `internal-${id}`,
    status: "absent",
    subject_name: "Matematika",
    group_name: "1.A",
    starts_at: "2026-11-17T07:00:00Z",
    ends_at: "2026-11-17T07:45:00Z",
    absence_minutes: 45,
    excuse_state: "unresolved",
    can_request_excuse: true,
    is_excused: false,
    late_minutes: null,
    missed_minutes: 45,
    excuse_reason: null,
    note: "Interní poznámka učitele",
    recorded_by: "teacher",
    excused_by: null,
    excused_at: null,
    unexcused_at: null,
    unexcused_by: null,
    recorded_at: "2026-11-17T08:00:00Z",
    updated_at: "2026-11-17T08:00:00Z",
    ...fields,
  };
}
