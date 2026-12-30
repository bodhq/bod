export const anchor = "2026-09-07";
const starts = `${anchor}T08:00:00+02:00`;
const ends = `${anchor}T08:45:00+02:00`;
export const lesson = {
  starts_at: starts,
  ends_at: ends,
  scheduled_date: anchor,
  original_starts_at: starts,
  original_ends_at: ends,
  change_type: "modified" as const,
  teacher_id: "teacher",
  original_teacher_id: "teacher",
  teacher_name: "Test Teacher",
  group_name: "1.A",
  group_id: "group",
  room_id: "new",
  room_name: "204",
  room_code: "204",
  original_room_id: "old",
  original_room_name: "108",
  subject_name: "Matematika",
  subject_code: "MAT",
  subject_id: "math",
  lesson_occurrence_id: "lesson",
  timetable_entry_id: "entry",
  timetable_version_id: "plan",
  unresolved_reasons: [],
};
