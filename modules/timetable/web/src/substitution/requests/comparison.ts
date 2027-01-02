import type {
  ChangeRequestContext,
  LessonChangesCreate,
  RequestLessonView,
  ScheduleLesson,
  SubstitutionPreview,
} from "@bod/api-client";
import type { TargetPeriod } from "../lessons/model";

import { localInstant } from "@bod/core";

export function compareRequest(context: ChangeRequestContext, changes: LessonChangesCreate[]) {
  const before = new Map(context.before.map((row) => [row.lesson_occurrence_id, row]));
  const after = new Map(context.after.map((row) => [row.lesson_occurrence_id, row]));
  const ids = new Set(changes.map((change) => change.lesson_occurrence_id));
  if (
    !ids.size ||
    ids.size !== changes.length ||
    ids.size !== context.before.length ||
    ids.size !== context.after.length
  )
    return null;
  const rows = [];
  for (const change of changes) {
    const current = before.get(change.lesson_occurrence_id);
    const proposed = after.get(change.lesson_occurrence_id);
    if (!current || !proposed || proposed.change_type !== change.change_type) return null;
    // zruseni nema budouci obsazeni, i kdyz API vrati puvodni hodnoty
    const cancelled = change.change_type === "cancelled";
    const unexpected =
      context.request.status === "proposed" &&
      !cancelled &&
      (proposed.teacher_id !== (change.replacement_teacher_id ?? current.teacher_id) ||
        proposed.room_id !==
          (change.room_changed ? (change.replacement_room_id ?? null) : current.room_id));
    rows.push({ current, proposed: cancelled ? null : proposed, unexpected, note: change.note });
  }
  return rows;
}

// v ulozene zadosti znamenaji vychozi hodnoty zachovani stavajici nahrady.
// primy nahled naopak rozlisuje vynechane pole od vyslovneho zruseni.
export function requestPreviewChanges(changes: LessonChangesCreate[]): LessonChangesCreate[] {
  return changes.map((change) => {
    const { lesson_occurrence_id, change_type } = change;
    const result: LessonChangesCreate = { lesson_occurrence_id, change_type };
    if (change_type === "cancelled") return result;
    if (change.replacement_teacher_id)
      result.replacement_teacher_id = change.replacement_teacher_id;
    if (change.replacement_date) result.replacement_date = change.replacement_date;
    if (change.replacement_time_slot_id)
      result.replacement_time_slot_id = change.replacement_time_slot_id;
    if (change.room_changed) {
      result.room_changed = true;
      result.replacement_room_id = change.replacement_room_id ?? null;
    }
    return result;
  });
}

function matchesLesson(
  actual: Record<string, unknown> | undefined,
  expected: RequestLessonView | ScheduleLesson,
) {
  return (
    !!actual &&
    actual.change_type === expected.change_type &&
    actual.teacher_id === expected.teacher_id &&
    actual.room_id === expected.room_id &&
    actual.subject_id === expected.subject_id &&
    actual.group_id === expected.group_id &&
    typeof actual.starts_at === "string" &&
    Date.parse(actual.starts_at) === Date.parse(expected.starts_at) &&
    typeof actual.ends_at === "string" &&
    Date.parse(actual.ends_at) === Date.parse(expected.ends_at)
  );
}

export function requestPreviewMatches(
  rows: NonNullable<ReturnType<typeof compareRequest>>,
  preview: SubstitutionPreview,
) {
  if (preview.before.length !== rows.length || preview.after.length !== rows.length) return false;
  const before = new Map(preview.before.map((row) => [row.lesson_occurrence_id, row]));
  const after = new Map(preview.after.map((row) => [row.lesson_occurrence_id, row]));
  return rows.every(({ current, proposed }) => {
    const id = current.lesson_occurrence_id;
    if (!matchesLesson(before.get(id), current)) return false;
    const result = after.get(id);
    return proposed ? matchesLesson(result, proposed) : result?.change_type === "cancelled";
  });
}

// The API returns instants. A move across a DST boundary must keep the school bell time.
function matchesTarget(
  lesson: ScheduleLesson,
  change: LessonChangesCreate,
  result: Record<string, unknown>,
  period?: TargetPeriod,
) {
  if (period && period.id !== change.replacement_time_slot_id) return false;
  const { starts_at, ends_at } = result;
  if (
    typeof starts_at !== "string" ||
    typeof ends_at !== "string" ||
    !Number.isFinite(Date.parse(starts_at)) ||
    !Number.isFinite(Date.parse(ends_at))
  )
    return false;
  const start = localInstant(lesson.starts_at);
  const day = change.replacement_date ?? start.slice(0, 10);
  const from = period?.from ?? start.slice(-5);
  const to = period?.to ?? localInstant(lesson.ends_at).slice(-5);
  return localInstant(starts_at) === `${day}T${from}` && localInstant(ends_at) === `${day}T${to}`;
}

// Validate the selection captured before preview, even if the schedule has since refetched.
export function directPreviewMatches(
  changes: LessonChangesCreate[],
  original: ScheduleLesson[],
  preview: SubstitutionPreview,
  targetPeriod?: TargetPeriod,
) {
  const count = changes.length;
  if (
    !count ||
    preview.before.length !== count ||
    preview.after.length !== count ||
    new Set(changes.map((change) => change.lesson_occurrence_id)).size !== count
  )
    return false;
  const selected = new Map(original.map((row) => [row.lesson_occurrence_id, row]));
  const before = new Map(preview.before.map((row) => [row.lesson_occurrence_id, row]));
  const after = new Map(preview.after.map((row) => [row.lesson_occurrence_id, row]));
  return changes.every((change) => {
    const id = change.lesson_occurrence_id;
    const lesson = selected.get(id);
    const result = after.get(id);
    if (!lesson || !result || !matchesLesson(before.get(id), lesson)) return false;
    for (const row of [before.get(id), result]) {
      if (
        row?.timetable_entry_id !== lesson.timetable_entry_id ||
        row?.timetable_version_id !== lesson.timetable_version_id ||
        row?.scheduled_date !== lesson.scheduled_date ||
        row?.group_id !== lesson.group_id ||
        row?.subject_id !== lesson.subject_id
      )
        return false;
    }
    if (result.change_type !== change.change_type) return false;
    if (change.change_type === "cancelled") return true;
    return (
      matchesTarget(lesson, change, result, targetPeriod) &&
      result.teacher_id === (change.replacement_teacher_id ?? lesson.teacher_id) &&
      result.room_id ===
        (change.room_changed ? (change.replacement_room_id ?? null) : lesson.room_id)
    );
  });
}
