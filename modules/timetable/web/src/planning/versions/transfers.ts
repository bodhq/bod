import type { ReplacementPreview } from "@bod/api-client";

// vazba musi odpovidat puvodnimu i cilovemu terminu, vcetne dne po prevodu
export function transferOutcomes(preview: ReplacementPreview) {
  const transfers = preview.occurrence_transfers;
  if (!transfers.length) return null;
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
    if (
      seen.has(id) ||
      !before ||
      !after ||
      before.timetable_entry_id !== transfer.source_entry_id ||
      before.scheduled_date !== transfer.source_scheduled_date ||
      after.timetable_entry_id !== transfer.timetable_entry_id ||
      after.scheduled_date !== transfer.scheduled_date
    )
      return [];
    seen.add(id);
    return [{ id, before, after }];
  });
  const incomplete =
    pairs.length !== transfers.length || preview.transferred_lessons?.length !== transfers.length;
  return { pairs, incomplete };
}
