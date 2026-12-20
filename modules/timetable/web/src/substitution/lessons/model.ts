import type { LessonChangesCreate, ScheduleLesson } from "@bod/api-client/types.gen";

export type ChangeValues = {
  kind: string;
  date: string;
  slot: string;
  teacher: string;
  room: string;
  note: string;
};

export type LessonSelection = {
  lessons: ScheduleLesson[];
  initial?: Partial<ChangeValues>;
  original?: ScheduleLesson[];
  originalNotes?: Record<string, string>;
};

export type SubstitutionDraft = {
  changes: LessonChangesCreate[];
  names: Record<string, Record<string, string>>;
  original: ScheduleLesson[];
  originalNotes?: Record<string, string>;
  values: Partial<ChangeValues>;
};

export const substitutionLessonKey = (lesson: ScheduleLesson) =>
  `${lesson.timetable_entry_id}:${lesson.scheduled_date}`;

export function canProposeChange(lesson: ScheduleLesson, teacher: string | null | undefined) {
  return !!teacher && lesson.teacher_id === teacher && lesson.change_type !== "cancelled";
}

export function needsSubstitution(lesson: ScheduleLesson) {
  return lesson.change_type !== "cancelled" && lesson.unresolved_reasons.length > 0;
}
