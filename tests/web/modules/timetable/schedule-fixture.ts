import type { ExtraPublicRead, ScheduleLesson } from "@bod/api-client/types.gen";

export const common = {
  group_id: "g",
  group_name: "2.A",
  subject_id: "s",
  subject_name: "Český jazyk",
  teacher_id: "t",
  teacher_name: "Jana Nová",
  room_id: "r",
  room_name: "Knihovna",
  starts_at: "2026-10-23T08:00:00+02:00",
  ends_at: "2026-10-23T08:45:00+02:00",
};
export const regular: ScheduleLesson = {
  ...common,
  change_type: "modified",
  room_code: " 101 ",
  subject_code: "ČJ",
  lesson_occurrence_id: "occurrence",
  timetable_entry_id: "entry",
  timetable_version_id: "v",
  scheduled_date: "2026-10-23",
  original_room_id: "old",
  original_teacher_id: "t",
  original_starts_at: common.starts_at,
  original_ends_at: common.ends_at,
  unresolved_reasons: [],
};
export const extra: ExtraPublicRead = {
  ...common,
  id: "entry",
  school_year_id: "year",
  status: "published",
  starts_at: "2026-10-26T09:00:00+01:00",
  ends_at: "2026-10-26T09:45:00+01:00",
};
export const first = {
  id: "first",
  time_grid_id: "grid",
  position: 1,
  start_time: "08:00:00",
  end_time: "08:45:00",
};
export const second = {
  ...first,
  id: "second",
  position: 2,
  start_time: "09:00:00",
  end_time: "09:45:00",
};
