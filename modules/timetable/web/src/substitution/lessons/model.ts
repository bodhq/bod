import type { ScheduleLesson } from "@bod/api-client/types.gen";

export const substitutionLessonKey = (lesson: ScheduleLesson) =>
  `${lesson.timetable_entry_id}:${lesson.scheduled_date}`;

export function needsSubstitution(lesson: ScheduleLesson) {
  return lesson.change_type !== "cancelled" && lesson.unresolved_reasons.length > 0;
}
