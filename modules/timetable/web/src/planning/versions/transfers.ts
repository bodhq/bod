import type { ReplacementPreview, ReplacementPreviewRequest } from "@bod/api-client";

export function lessonKey(lesson: { timetable_entry_id: string; scheduled_date?: string | null }) {
  return `${lesson.timetable_entry_id}:${lesson.scheduled_date}`;
}

// vazba musi odpovidat puvodnimu i cilovemu terminu, vcetne dne po prevodu
export function transferOutcomes(preview: ReplacementPreview, request: ReplacementPreviewRequest) {
  const transfers = preview.occurrence_transfers;
  const targets = new Map(preview.replacement_lessons.map((row) => [lessonKey(row), row]));
  const requested = new Map(
    request.mappings?.map((row) => [row.lesson_occurrence_id, lessonKey(row)]),
  );
  const retired = new Set(request.retire_occurrence_ids);
  const used = new Set<string>();
  const previous = new Map(
    preview.replaced_lessons
      .filter((row) => row.lesson_occurrence_id)
      .map((row) => [row.lesson_occurrence_id, row]),
  );
  const results = new Map(
    (preview.transferred_lessons ?? []).map((row) => [row.lesson_occurrence_id, row]),
  );
  const seen = new Set<string>();
  const pairs = transfers.flatMap((transfer) => {
    const id = transfer.lesson_occurrence_id;
    const before = previous.get(id);
    const after = results.get(id);
    const key = lessonKey(transfer);
    const target = targets.get(key);
    if (
      seen.has(id) ||
      !before ||
      !after ||
      !target ||
      target.lesson_occurrence_id ||
      used.has(key) ||
      (requested.has(id) && requested.get(id) !== key) ||
      before.subject_id !== target.subject_id ||
      before.group_id !== target.group_id ||
      before.subject_id !== after.subject_id ||
      before.group_id !== after.group_id ||
      before.timetable_entry_id !== transfer.source_entry_id ||
      before.scheduled_date !== transfer.source_scheduled_date ||
      after.timetable_entry_id !== transfer.timetable_entry_id ||
      after.scheduled_date !== transfer.scheduled_date
    )
      return [];
    seen.add(id);
    used.add(key);
    return [{ id, before, after }];
  });
  // Nevyřešené hodiny jsou během volby běžné. Při potvrzení musí mít každá právě jeden výsledek.
  const historyMatches = preview.retired_lessons.every((row) => {
    const id = row.lesson_occurrence_id;
    if (!id || seen.has(id) || !retired.has(id)) return false;
    const source = previous.get(id);
    if (!source || lessonKey(source) !== lessonKey(row)) return false;
    seen.add(id);
    return true;
  });
  const incomplete =
    pairs.length !== transfers.length ||
    (preview.transferred_lessons?.length ?? 0) !== transfers.length ||
    (preview.can_confirm &&
      (!historyMatches ||
        retired.size !== preview.retired_lessons.length ||
        seen.size !== previous.size ||
        [...requested.keys()].some((id) => !seen.has(id) || retired.has(id))));
  return !transfers.length && !incomplete ? null : { pairs, incomplete };
}
