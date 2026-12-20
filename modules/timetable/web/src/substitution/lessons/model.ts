import type { ScheduleLesson } from "@bod/api-client/types.gen";

export const substitutionLessonKey = (lesson: ScheduleLesson) =>
  `${lesson.timetable_entry_id}:${lesson.scheduled_date}`;

export function canProposeChange(lesson: ScheduleLesson, teacher: string | null | undefined) {
  return !!teacher && lesson.teacher_id === teacher && lesson.change_type !== "cancelled";
}

export function needsSubstitution(lesson: ScheduleLesson) {
  return lesson.change_type !== "cancelled" && lesson.unresolved_reasons.length > 0;
}
