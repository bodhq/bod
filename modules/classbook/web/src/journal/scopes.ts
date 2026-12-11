import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";

export type JournalScope = { id: string; name: string; groupIds: Set<string> };

// trida zahrnuje podskupiny podle metadat rozvrhu, nikdy podle podobnosti nazvu
export function journalScopes(
  entries: ClassbookEntriesRead[],
  lessons: ScheduleLesson[],
  names: Record<string, string>,
) {
  const scopes = new Map<string, JournalScope>();
  const grouped = new Set<string>();
  for (const lesson of lessons) {
    for (const schoolClass of lesson.classes ?? []) {
      const id = `class:${schoolClass.id}`;
      const scope = scopes.get(id) ?? { id, name: schoolClass.name, groupIds: new Set<string>() };
      scope.groupIds.add(lesson.group_id);
      scopes.set(id, scope);
      grouped.add(lesson.group_id);
    }
  }
  for (const row of [...entries, ...lessons]) {
    if (grouped.has(row.group_id)) continue;
    const id = `group:${row.group_id}`;
    const name = names[row.group_id];
    if (!name) continue;
    scopes.set(id, { id, name, groupIds: new Set([row.group_id]) });
  }
  return [...scopes.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}
