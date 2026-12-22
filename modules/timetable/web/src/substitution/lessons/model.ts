import type {
  LessonChangesCreate,
  ScheduleLesson,
  SubstitutionPreview,
} from "@bod/api-client/types.gen";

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

export const substitutionLessonKey = (
  lesson: Pick<ScheduleLesson, "scheduled_date" | "timetable_entry_id">,
) => `${lesson.timetable_entry_id}:${lesson.scheduled_date}`;

export function canProposeChange(lesson: ScheduleLesson, teacher: string | null | undefined) {
  return !!teacher && lesson.teacher_id === teacher && lesson.change_type !== "cancelled";
}

export function needsSubstitution(lesson: ScheduleLesson) {
  return lesson.change_type !== "cancelled" && lesson.unresolved_reasons.length > 0;
}

// stejna hodina se opakuje v ruznych dnech, i po presunu rozhoduje puvodni datum
// null znamena, ze se blok nerozpojil, prazdny seznam ponecha jen navod k rucni oprave
export function incompleteBlocks(
  preview: SubstitutionPreview,
  lessons: ScheduleLesson[],
  changes: LessonChangesCreate[],
) {
  const issues = (preview.issue_changes?.introduced ?? preview.issues).filter(
    (issue) => issue.code === "block_substitution",
  );
  if (!issues.length) return null;
  const scheduled = new Map(lessons.map((row) => [substitutionLessonKey(row), row]));
  const selected = new Set(changes.map((row) => row.lesson_occurrence_id));
  const missing = new Map<string, ScheduleLesson>();
  for (const issue of issues) {
    if (!issue.first_date || !issue.entry_ids?.length || (issue.occurrences ?? 1) > 1) return [];
    let includesSelected = false;
    for (const id of issue.entry_ids) {
      const key = substitutionLessonKey({
        timetable_entry_id: id,
        scheduled_date: issue.first_date,
      });
      const lesson = scheduled.get(key);
      if (!lesson) return [];
      if (lesson.lesson_occurrence_id && selected.has(lesson.lesson_occurrence_id))
        includesSelected = true;
      else missing.set(key, lesson);
    }
    if (!includesSelected) return [];
  }
  return [...missing.values()];
}
