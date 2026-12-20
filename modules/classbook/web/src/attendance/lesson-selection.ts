import { schoolDay } from "@bod/core";

export const lessonLimit = 100;

export function spansDays(rows: readonly { starts_at: string | null }[]) {
  if (rows.length < 2) return false;
  const start = rows[0]?.starts_at;
  const first = start ? schoolDay(start) : null;
  return rows.some((row) => !row.starts_at || schoolDay(row.starts_at) !== first);
}
