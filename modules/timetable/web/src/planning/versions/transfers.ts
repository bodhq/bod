import type { ReplacedLesson, ReplacementPreview } from "@bod/api-client";

// puvodni nabidka terminu neobsahuje zmeny vyuky po prevodu
export function transferOutcomes(
  preview: ReplacementPreview & { transferred_lessons?: ReplacedLesson[] },
) {
  if (!preview.occurrence_transfers.length || !preview.transferred_lessons) return null;
  const previous = new Map(preview.replaced_lessons.map((row) => [row.lesson_occurrence_id, row]));
  const results = new Map(
    preview.transferred_lessons.map((row) => [row.lesson_occurrence_id, row]),
  );
  const pairs = preview.occurrence_transfers.flatMap(({ lesson_occurrence_id: id }) => {
    const before = previous.get(id);
    const after = results.get(id);
    return before && after ? [{ id, before, after }] : [];
  });
  return { pairs, incomplete: pairs.length !== preview.occurrence_transfers.length };
}
