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

export type TargetPeriod = { id: string; from: string; to: string };

export type SubstitutionDraft = {
  targetPeriod?: TargetPeriod;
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

// po zruseni vraci kontrola jen zbyvajici hodiny. delsi radu nelze
// jednoznacne rozdelit na bloky, proto ji nenabizime celou ke zruseni.
export function remainingBlock(
  preview: SubstitutionPreview,
  lessons: ScheduleLesson[],
  changes: LessonChangesCreate[],
) {
  const change = changes[0];
  if (changes.length !== 1 || change?.change_type !== "cancelled") return null;
  const errors = preview.issue_changes?.introduced.filter((issue) => issue.severity === "error");
  const issue = errors?.[0];
  if (errors?.length !== 1 || issue?.code !== "consecutive_substitution") return null;
  const {
    first_date: day,
    entry_ids: ids,
    required_consecutive_periods: required,
    actual_consecutive_periods: actual,
  } = issue;
  if (
    !day ||
    !required ||
    !actual ||
    actual + 1 !== required ||
    !ids ||
    ids.length !== actual ||
    new Set(ids).size !== actual ||
    (issue.occurrences ?? 1) !== 1
  )
    return null;
  const selected = lessons.find(
    (lesson) => lesson.lesson_occurrence_id === change.lesson_occurrence_id,
  );
  if (
    !selected ||
    selected.change_type ||
    selected.scheduled_date !== day ||
    ids.includes(selected.timetable_entry_id)
  )
    return null;
  const remaining = lessons.filter(
    (lesson) => lesson.scheduled_date === day && ids.includes(lesson.timetable_entry_id),
  );
  if (
    remaining.length !== actual ||
    new Set(remaining.map((row) => row.timetable_entry_id)).size !== actual ||
    remaining.some(
      (row) =>
        row.change_type ||
        row.timetable_version_id !== selected.timetable_version_id ||
        row.teacher_id !== selected.teacher_id ||
        row.room_id !== selected.room_id ||
        row.group_id !== selected.group_id ||
        row.subject_id !== selected.subject_id,
    )
  )
    return null;
  return remaining;
}
