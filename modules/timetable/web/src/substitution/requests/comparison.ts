import type { ChangeRequestContext, LessonChangesCreate } from "@bod/api-client";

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
