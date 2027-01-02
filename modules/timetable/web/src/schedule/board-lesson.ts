import type { ExtraPublicRead, ScheduleLesson } from "@bod/api-client/types.gen";

export type BoardLesson = ScheduleLesson | ExtraPublicRead;

export function hasMissingClassData(extras: readonly ExtraPublicRead[]) {
  return extras.some((row) => row.status === "published" && !Array.isArray(row.classes));
}

export function lessonKey(lesson: BoardLesson) {
  return "id" in lesson
    ? `extra:${lesson.id}`
    : `${lesson.timetable_entry_id}:${lesson.scheduled_date}`;
}

export function lessonRoom(lesson: BoardLesson) {
  return ("room_code" in lesson && lesson.room_code?.trim()) || lesson.room_name?.trim() || null;
}

export function isCancelled(lesson: BoardLesson) {
  return ("status" in lesson ? lesson.status : lesson.change_type) === "cancelled";
}
