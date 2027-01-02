import type { DateRangeValue, Row } from "@bod/core";

import { addDays, isSchoolDate } from "@bod/core";

// konec skolniho roku je v api vylucny, konec vyberu je vcetne.
export function daysOffPreview({ from, to }: DateRangeValue, year: Row, days: Row[]) {
  if (
    !isSchoolDate(from) ||
    !isSchoolDate(to) ||
    from > to ||
    from < String(year.starts_on) ||
    to >= String(year.ends_on)
  )
    return null;
  const existing = new Map(days.map((day) => [String(day.calendar_date), day]));
  const dates: string[] = [];
  const skipped: Row[] = [];
  let weekends = 0;
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const day = existing.get(date);
    if (day) skipped.push(day);
    else if ([0, 6].includes(new Date(date).getUTCDay())) weekends++;
    else dates.push(date);
  }
  return { dates, skipped, weekends };
}
