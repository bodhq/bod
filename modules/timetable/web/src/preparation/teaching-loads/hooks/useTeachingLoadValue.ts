import type { Row } from "@bod/core";
import type { useTeachingLoadDrafts } from "./useTeachingLoadDrafts";

export function useTeachingLoadValue({
  assignment,
  week,
  current,
  drafts,
}: {
  assignment: Row;
  week: Row;
  current?: Row;
  drafts: ReturnType<typeof useTeachingLoadDrafts>;
}) {
  const stored = current ? String(current.periods) : "";
  const draft = drafts.drafts[`${assignment.id}:${week.id}`];
  const value = draft?.value ?? stored;
  const setValue = (next: string) =>
    drafts.edit(String(assignment.id), String(week.id), next, stored);
  return { value, setValue, dirty: !!draft, stored, original: draft?.original ?? stored };
}
