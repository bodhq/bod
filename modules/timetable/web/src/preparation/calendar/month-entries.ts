import { addDays, type Row } from "@bod/core";

import { czechTerms, selectedTerms, type TermKind, termKinds } from "./czech-terms";

export type CalendarEntry = {
  from: string;
  to: string;
  teaching: boolean;
  reason: string;
  suggestion?: TermKind;
};

function ranges(entries: CalendarEntry[]) {
  const result: CalendarEntry[] = [];
  for (const entry of entries.sort((a, b) => a.from.localeCompare(b.from))) {
    const previous = result.at(-1);
    if (
      previous &&
      previous.teaching === entry.teaching &&
      previous.reason === entry.reason &&
      previous.suggestion === entry.suggestion &&
      addDays(previous.to, 1) === entry.from
    ) {
      previous.to = entry.to;
    } else result.push(entry);
  }
  return result;
}

export function monthEntries(month: string, days: Row[], year?: Row) {
  const calendar = year && czechTerms(year, days, "");
  const terms = calendar && selectedTerms(calendar, [...termKinds]);
  const suggestions = new Map<string, TermKind>();
  for (const date of terms?.dates ?? []) {
    const kind = terms?.reasons.get(date);
    if (kind && date.startsWith(month)) suggestions.set(date, kind);
  }
  const saved = days.filter((day) => String(day.calendar_date).startsWith(month));
  return {
    supported: !!calendar,
    suggestions,
    proposed: ranges(
      [...suggestions].map(([date, suggestion]) => ({
        from: date,
        to: date,
        teaching: false,
        reason: "",
        suggestion,
      })),
    ),
    confirmed: ranges(
      saved.map((day) => ({
        from: String(day.calendar_date),
        to: String(day.calendar_date),
        teaching: !!day.is_teaching_day,
        reason: String(day.reason ?? ""),
      })),
    ),
  };
}
