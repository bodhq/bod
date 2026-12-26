import type { DayLesson } from "../hooks/useDayLessons";

import { timeLabel } from "@bod/core";

// rozsah vyuky pro zvoleny den, aktualni cas ukazuje zahlavi.
export function SchoolHours({ lessons }: { lessons: readonly DayLesson[] }) {
  // soubezne skupiny mohou koncit v ruznou dobu
  let first = lessons[0]?.starts;
  let last = lessons[0]?.ends;
  if (!first || !last) return null;
  for (const lesson of lessons) {
    if (Date.parse(lesson.starts) < Date.parse(first)) first = lesson.starts;
    if (Date.parse(lesson.ends) > Date.parse(last)) last = lesson.ends;
  }
  return (
    <span className="overview-hours">
      <time dateTime={first}>{timeLabel(first)}</time>
      <span>–</span>
      <time dateTime={last}>{timeLabel(last)}</time>
    </span>
  );
}
