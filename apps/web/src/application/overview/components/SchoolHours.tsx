import type { DayLesson } from "../hooks/useDayLessons";

import { timeLabel, useTranslation } from "@bod/core";

// rozsah vyuky pro zvoleny den, aktualni cas ukazuje zahlavi.
export function SchoolHours({
  lessons,
  now,
}: {
  lessons: readonly DayLesson[];
  now?: number | null;
}) {
  const { t } = useTranslation("overview");
  const periods = lessons
    .map(({ starts, ends }) => ({ start: Date.parse(starts), end: Date.parse(ends), starts, ends }))
    .sort((a, b) => a.start - b.start);
  const first = periods[0];
  if (
    !first ||
    periods.some(
      ({ start, end }) => !Number.isFinite(start) || !Number.isFinite(end) || start >= end,
    )
  )
    return null;
  const last = periods.reduce((a, b) => (a.end > b.end ? a : b));
  if (now != null) {
    const end = timeLabel(last.ends);
    if (now >= last.end) return <span>{t("day.finished", { end })}</span>;
    // soubehy a navazujici hodiny tvori jeden blok bez prestavky
    let until = now;
    let hint = null;
    for (const period of periods) {
      if (period.start > until) {
        if (until > now) {
          const count = Math.floor((period.start - until) / 60000);
          if (count > 0)
            hint = t("day.nextBreak", { time: timeLabel(new Date(until).toISOString()), count });
        } else {
          const count = Math.ceil((period.start - now) / 60000);
          hint =
            now < first.start && count > 60
              ? t("day.startsAt", { time: timeLabel(first.starts) })
              : t(now < first.start ? "day.startsIn" : "day.breakLeft", { count });
        }
        break;
      }
      until = Math.max(until, period.end);
    }
    return (
      <>
        {hint && <span>{hint}</span>}
        <span>{t("day.endsAt", { end })}</span>
      </>
    );
  }
  return (
    <span className="overview-hours">
      <time dateTime={first.starts}>{timeLabel(first.starts)}</time>
      <span>–</span>
      <time dateTime={last.ends}>{timeLabel(last.ends)}</time>
    </span>
  );
}
